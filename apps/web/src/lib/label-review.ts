import type { LabelStatus } from './labels.js';

type PageStatus = LabelStatus | 'checked' | 'reprint';
interface Review {
  chosen: string[];
  byId: Record<string, PageStatus>;
}

/** Only the current preview lives in the page session. No bitmaps, names or commands are stored. */
class LabelReview {
  private listeners = new Set<() => void>();
  private value: Review;
  constructor(
    readonly key: string,
    ids: string[],
  ) {
    this.value = { chosen: [...ids], byId: {} };
  }
  snapshot = () => this.value;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  private update(next: Review) {
    this.value = next;
    this.listeners.forEach((fn) => fn());
  }
  choose(id: string, selected: boolean) {
    const { chosen, byId } = this.value;
    if (byId[id] === 'uncertain' || byId[id] === 'printing' || chosen.includes(id) === selected)
      return;
    this.update({
      byId,
      chosen: selected ? [...chosen, id] : chosen.filter((prev) => prev !== id),
    });
  }
  record(id: string, status: LabelStatus) {
    const { chosen, byId } = this.value;
    this.update({
      byId: { ...byId, [id]: status },
      chosen:
        status === 'done' || status === 'uncertain' ? chosen.filter((prev) => prev !== id) : chosen,
    });
  }
  confirm(id: string, printed: boolean) {
    const { chosen, byId } = this.value;
    if (byId[id] !== 'uncertain') return;
    this.update({
      byId: { ...byId, [id]: printed ? 'checked' : 'reprint' },
      chosen: printed ? chosen : [...chosen, id],
    });
  }
}

// A fresh PrinterProvider creates a fresh owner on login, expiry or account change.
const active = new WeakMap<object, LabelReview>();
export function labelReviewFor(owner: object, household: string, ids: string[]) {
  const key = JSON.stringify([household, ids]);
  const current = active.get(owner);
  if (current?.key === key) return current;
  const review = new LabelReview(key, ids);
  active.set(owner, review);
  return review;
}
export function endLabelReview(owner: object) {
  const review = active.get(owner);
  if (
    review &&
    !Object.values(review.snapshot().byId).some(
      (status) => status === 'printing' || status === 'uncertain',
    )
  )
    active.delete(owner);
}
