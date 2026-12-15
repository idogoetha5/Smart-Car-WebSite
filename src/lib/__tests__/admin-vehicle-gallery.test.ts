import { describe, expect, it } from 'vitest';
import { composeVehicleGallery } from '@/lib/admin-vehicle-gallery';

describe('admin rental vehicle gallery', () => {
  it('saves the new hero and all new gallery photos in selected order', () => {
    expect(composeVehicleGallery('front', [], ['rear', 'side'])).toEqual(['front', 'rear', 'side']);
  });
  it('preserves existing angles while replacing the hero or uploading more', () => {
    const original = ['old-front', 'existing-side', 'existing-rear'];
    expect(composeVehicleGallery('new-front', original, ['new-angle'])).toEqual(['new-front', 'existing-side', 'existing-rear', 'new-angle']);
    expect(original).toEqual(['old-front', 'existing-side', 'existing-rear']);
    expect(composeVehicleGallery('old-front', original, [])).toEqual(original);
  });
  it('does not duplicate new images or change existing duplicate entries', () => {
    expect(composeVehicleGallery('front', ['front', 'side', 'side'], ['side', '', 'rear', 'rear'])).toEqual(['front', 'side', 'side', 'rear']);
  });
  it('preserves additional pictures when the primary was explicitly removed', () => {
    expect(composeVehicleGallery('', ['front', 'side'], ['rear'])).toEqual(['side', 'rear']);
  });
});
