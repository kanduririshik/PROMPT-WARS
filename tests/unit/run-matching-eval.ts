import { DEFAULT_MATCHING_CONFIG, scoreCandidatePair } from '@/lib/matching/engine';
import { MATCHING_EVAL_DATASET } from './matching-dataset';

export function evaluateMatchingDataset() {
  let tp = 0;
  let fp = 0;
  let tn = 0;
  let fn = 0;

  const ambiguousCases: Array<{
    id: string;
    category: string;
    score: number;
    classification: string;
  }> = [];

  const nonAmbiguousFailures: Array<{
    id: string;
    expected: boolean;
    predicted: boolean;
    score: number;
    classification: string;
  }> = [];

  for (const item of MATCHING_EVAL_DATASET) {
    const res = scoreCandidatePair(
      item.lost,
      item.found,
      null,
      DEFAULT_MATCHING_CONFIG
    );
    const predictedPositive = res.classification !== 'insufficient_match';

    if (item.expectedMatch === 'ambiguous') {
      ambiguousCases.push({
        id: item.id,
        category: item.category,
        score: res.match_score,
        classification: res.classification,
      });
      continue;
    }

    if (item.expectedMatch && predictedPositive) tp++;
    else if (!item.expectedMatch && predictedPositive) {
      fp++;
      nonAmbiguousFailures.push({
        id: item.id,
        expected: false,
        predicted: true,
        score: res.match_score,
        classification: res.classification,
      });
    } else if (!item.expectedMatch && !predictedPositive) tn++;
    else {
      fn++;
      nonAmbiguousFailures.push({
        id: item.id,
        expected: true,
        predicted: false,
        score: res.match_score,
        classification: res.classification,
      });
    }
  }

  const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
  const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
  const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;

  return {
    totalCases: MATCHING_EVAL_DATASET.length,
    nonAmbiguousCases: tp + fp + tn + fn,
    tp,
    fp,
    tn,
    fn,
    precision: Number(precision.toFixed(4)),
    recall: Number(recall.toFixed(4)),
    f1: Number(f1.toFixed(4)),
    ambiguousCases,
    nonAmbiguousFailures,
  };
}

if (require.main === module) {
  const report = evaluateMatchingDataset();
  console.log(JSON.stringify(report, null, 2));
}
