function out = dlt_back(csvPath, outputDir)
%DLT_BACK  Rolling conditional logit on all 66 unordered DLT back-zone pairs.
%   out = dlt_back() reads dlt_history.csv next to this file, oldest first.
%   out = dlt_back(csvPath, outputDir) overrides either path. No toolboxes.
%   out.scores is in lexical order. out.ranking is sorted by fitted score.
%   The fit describes the supplied sample. It does not establish an edge.

    root = fileparts(mfilename('fullpath'));
    if nargin < 1 || isempty(csvPath)
        csvPath = fullfile(root, 'dlt_history.csv');
    end
    if nargin < 2 || isempty(outputDir)
        outputDir = fullfile(root, 'results');
    end
    [issues, draws] = read_history(csvPath);
    n = size(draws, 1);
    pairs = sortrows(nchoosek(1:12, 2));
    m = size(pairs, 1);
    [~, observed] = ismember(draws, pairs, 'rows');
    [X, baseline] = make_features(draws, pairs, observed);

    % Block 1 is draw 31. Append one further block for the next draw.
    % The observed row for each completed block indexes its actual pair.
    observedRows = (0:n-31)' * m + observed(31:n);
    report = zeros(n - 100, 9);
    for t = 101:n+1
        k = t - 31;
        beta = fit_logit(X(1:k*m, :), observedRows(1:k), m);
        p = softmax(X(k*m + (1:m), :) * beta);
        best = find(max(p) - p < 1e-12, 1);
        if t <= n
            report(t-100, :) = [issues(t), pairs(best, :), baseline(k+1, :), ...
                draws(t, :), p(observed(t)), p(best)];
        end
    end

    out.beta = beta;
    out.scores = [pairs, p];
    % Keep CSV rows lexical. Break ties in the ranked view by the same order.
    remaining = p;
    order = zeros(m, 1);
    for i = 1:m
        order(i) = find(max(remaining) - remaining < 1e-12, 1);
        remaining(order(i)) = -Inf;
    end
    out.ranking = out.scores(order, :);
    out.top = out.ranking(1, :);
    out.backtest = report;
    out.modelHits = hit_counts(report(:, 2:3), report(:, 6:7));
    out.frequencyHits = hit_counts(report(:, 4:5), report(:, 6:7));
    out.meanNLL = -mean(log(report(:, 8)));

    if ~exist(outputDir, 'dir')
        [ok, msg] = mkdir(outputDir);
        if ~ok, error('dlt_back:output', '%s', msg); end
    end
    write_csv(fullfile(outputDir, 'scores.csv'), 'a,b,probability', ...
        '%d,%d,%.17g\n', out.scores);
    write_csv(fullfile(outputDir, 'backtest.csv'), 'issue,ma,mb,ha,hb,a,b,p_actual,p_top', ...
        '%05d,%d,%d,%d,%d,%d,%d,%.17g,%.17g\n', report);
    write_csv(fullfile(outputDir, 'coefficients.csv'), 'w10,w30,gap,pair', ...
        '%.17g,%.17g,%.17g,%.17g\n', beta');

    fprintf('DLT back zone through %05d, %d rolling tests\n', issues(end), n-100);
    fprintf('Model     hits (2 / 1 / 0)   %d / %d / %d\n', out.modelHits);
    fprintf('Frequency hits (2 / 1 / 0)   %d / %d / %d\n', out.frequencyHits);
    fprintf('Mean log loss %.8f, uniform %.8f\n', out.meanNLL, log(m));
    fprintf('Next model top pair %02d %02d, fitted probability %.8f\n', out.top);
end

function [issues, draws] = read_history(path)
    [fid, msg] = fopen(path, 'rt');
    if fid < 0, error('dlt_back:input', '%s', msg); end
    cleanup = onCleanup(@() fclose(fid));
    if ~strcmp(strtrim(fgetl(fid)), 'issue,date,b1,b2')
        error('dlt_back:header', 'Expected issue,date,b1,b2.');
    end
    data = textscan(fid, '%s%s%f%f', 'Delimiter', ',', 'ReturnOnError', false);
    n = numel(data{1});
    if n < 101 || any(cellfun(@numel, data) ~= n)
        error('dlt_back:length', 'Expected at least 101 complete draws.');
    end
    issues = str2double(data{1});
    if any(cellfun('isempty', regexp(data{1}, '^[0-9]{5}$', 'once'))) || ...
            any(diff(issues) <= 0) || any(diff(datenum(data{2}, 'yyyy-mm-dd')) <= 0)
        error('dlt_back:order', 'Expected unique issues and dates, oldest first.');
    end
    draws = sort([data{3}, data{4}], 2);
    if any(draws(:) < 1 | draws(:) > 12 | draws(:) ~= fix(draws(:))) || ...
            any(draws(:, 1) == draws(:, 2))
        error('dlt_back:pair', 'Each draw must contain two different integers from 1 to 12.');
    end
end

function [X, baseline] = make_features(draws, pairs, observed)
    n = size(draws, 1);
    m = size(pairs, 1);
    present = zeros(n, 12);
    present(sub2ind([n, 12], [(1:n)'; (1:n)'], draws(:))) = 1;
    X = zeros((n-29)*m, 4);
    baseline = zeros(n-29, 2);
    a = pairs(:, 1);
    b = pairs(:, 2);
    for t = 31:n+1
        % Only t-30 through t-1 are visible when scoring draw t.
        previous = t-30:t-1;
        recent = present(previous, :);
        c10 = sum(recent(21:30, :), 1)';
        c30 = sum(recent, 1)';
        [seen, first] = max(flipud(recent), [], 1);
        gap = first' - 1;
        gap(seen == 0) = 30;
        together = accumarray(observed(previous(:)), 1, [m, 1]);
        X((t-31)*m + (1:m), :) = [(c10(a)+c10(b))/10, (c30(a)+c30(b))/30, ...
            (gap(a)+gap(b))/60, together/30];
        ranked = sortrows([-c30, gap, (1:12)'], [1 2 3]);
        baseline(t-30, :) = sort(ranked(1:2, 3))';
    end
end

function p = softmax(logits)
    e = exp(logits - max(logits, [], 1));
    p = e ./ sum(e, 1);
end

function beta = fit_logit(X, observedRows, m)
    % Sum of choice-set NLLs plus 0.5 * lambda * ||beta||^2.
    % Each block contributes the covariance of its 66 feature vectors.
    k = numel(observedRows);
    target = sum(X(observedRows, :), 1)';
    lambda = 2;
    beta = zeros(4, 1);
    for iter = 1:25
        p = softmax(reshape(X * beta, m, k));
        weighted = X .* p(:);
        mu = reshape(sum(reshape(weighted, m, []), 1), k, 4);
        grad = sum(mu, 1)' - target + lambda * beta;
        H = X' * weighted - mu' * mu + lambda * eye(4);
        step = H \ grad;
        beta = beta - step;
        if norm(step, inf) < 1e-10, break; end
    end
end

function counts = hit_counts(pred, actual)
    hits = sum((pred == actual(:, 1)) | (pred == actual(:, 2)), 2);
    counts = [sum(hits == 2), sum(hits == 1), sum(hits == 0)];
end

function write_csv(path, header, fmt, values)
    [fid, msg] = fopen(path, 'wt');
    if fid < 0, error('dlt_back:output', '%s', msg); end
    cleanup = onCleanup(@() fclose(fid));
    fprintf(fid, '%s\n', header);
    fprintf(fid, fmt, values');
end
