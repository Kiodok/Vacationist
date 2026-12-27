import { describe, it, expect, beforeEach } from 'vitest';
import { useStoreRatingSheetStore } from './storeRatingSheetStore';

describe('storeRatingSheetStore', () => {
  beforeEach(() => {
    useStoreRatingSheetStore.setState({ visible: false });
  });

  it('starts hidden and toggles visible via open() and close()', () => {
    expect(useStoreRatingSheetStore.getState().visible).toBe(false);

    useStoreRatingSheetStore.getState().open();
    expect(useStoreRatingSheetStore.getState().visible).toBe(true);

    useStoreRatingSheetStore.getState().close();
    expect(useStoreRatingSheetStore.getState().visible).toBe(false);
  });
});
