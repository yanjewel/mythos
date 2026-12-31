"""用 NumPy 独立复算后区模型，逐行核对同目录 results 下的三份 CSV。"""

import csv
from collections import Counter
from datetime import date
from itertools import combinations
from pathlib import Path

import numpy as np


ROOT = Path(__file__).resolve().parent
BALLS = range(1, 13)
PAIRS = list(combinations(BALLS, 2))
TOL = 1e-12


def read_csv(path, header):
    with path.open(encoding="utf-8-sig", newline="") as file:
        reader = csv.reader(file)
        fields = header.split(",")
        if next(reader, None) != fields:
            raise ValueError(f"{path.name} 表头不符")
        rows = list(reader)
    if not rows or any(len(row) != len(fields) for row in rows):
        raise ValueError(f"{path.name} 数据不完整")
    return rows


def features(previous):
    # previous 按时间升序，只含待评估期之前的 30 期。
    c10 = Counter(x for pair in previous[-10:] for x in pair)
    c30 = Counter(x for pair in previous for x in pair)
    together = Counter(previous)
    gap = {x: next((i for i, pair in enumerate(reversed(previous)) if x in pair), 30)
           for x in BALLS}
    ranked = sorted(BALLS, key=lambda x: (-c30[x], gap[x], x))
    matrix = [[(c10[a] + c10[b]) / 10, (c30[a] + c30[b]) / 30,
               (gap[a] + gap[b]) / 60, together[a, b] / 30] for a, b in PAIRS]
    return matrix, sorted(ranked[:2])


def softmax(scores):
    weights = np.exp(scores - np.max(scores, axis=-1, keepdims=True))
    return weights / weights.sum(axis=-1, keepdims=True)


def fit(x, y):
    target = x[np.arange(len(y)), y]
    beta = np.zeros(4)
    for _ in range(25):
        probabilities = softmax(x @ beta)
        mean = np.einsum("ij,ijk->ik", probabilities, x)
        grad = (mean - target).sum(axis=0) + 2 * beta
        # 在每期内中心化，直接累计各候选组合的加权外积。
        centered = x - mean[:, None, :]
        hessian = np.einsum("ij,ijk,ijl->kl", probabilities, centered, centered)
        step = np.linalg.solve(hessian + 2 * np.eye(4), grad)
        beta -= step
        if np.max(np.abs(step)) < 1e-10:
            return beta
    raise ArithmeticError(f"训练至第 {len(y) + 30} 期时牛顿迭代未收敛")


def recompute(rows):
    draws = [tuple(sorted((int(a), int(b)))) for _, _, a, b in rows]
    issues = [int(row[0]) for row in rows]
    dates = [date.fromisoformat(row[1]) for row in rows]
    if len(rows) < 101 or any(pair not in PAIRS for pair in draws):
        raise ValueError("后区号码不合法或历史期数不足")
    for sequence in (issues, dates):
        if any(a >= b for a, b in zip(sequence, sequence[1:])):
            raise ValueError("期号与日期须严格递增")

    blocks, hot = zip(*(features(draws[t-30:t]) for t in range(30, len(rows) + 1)))
    x = np.asarray(blocks)
    y = np.array([PAIRS.index(pair) for pair in draws[30:]])
    report = []
    for k in range(70, len(y) + 1):
        beta = fit(x[:k], y[:k])
        p = softmax(x[k] @ beta)
        top = int(np.flatnonzero(p.max() - p < TOL)[0])
        if k < len(y):
            t = k + 30
            report.append([issues[t], *PAIRS[top], *hot[k], *draws[t], p[y[k]], p[top]])
    return np.array(report), np.column_stack((PAIRS, p)), beta[None, :]


def check(path, header, expected, exact):
    actual = np.array(read_csv(path, header), dtype=float)
    np.testing.assert_equal(actual.shape, expected.shape, err_msg=path.name)
    np.testing.assert_array_equal(actual[:, :exact], expected[:, :exact], err_msg=path.name)
    np.testing.assert_allclose(actual[:, exact:], expected[:, exact:], rtol=0, atol=TOL,
                               equal_nan=False, err_msg=path.name)
    print(f"{path.name} OK · {len(actual)} 行 · 最大绝对误差 {np.max(np.abs(actual - expected)):.3g}")


def main():
    rows = read_csv(ROOT / "dlt_history.csv", "issue,date,b1,b2")
    report, scores, beta = recompute(rows)
    results = ROOT / "results"
    check(results / "backtest.csv", "issue,ma,mb,ha,hb,a,b,p_actual,p_top", report, 7)
    check(results / "scores.csv", "a,b,probability", scores, 2)
    check(results / "coefficients.csv", "w10,w30,gap,pair", beta, 0)
    for name, start in (("模型", 1), ("频次基准", 3)):
        hits = Counter(len(set(r[start:start+2]).intersection(r[5:7])) for r in report)
        print(f"{name} 两中 / 一中 / 零中  {hits[2]} / {hits[1]} / {hits[0]}")
    print(f"平均负对数损失 {-np.log(report[:, 7]).mean():.10f}，均匀基准 {np.log(len(PAIRS)):.10f}")


if __name__ == "__main__":
    main()
