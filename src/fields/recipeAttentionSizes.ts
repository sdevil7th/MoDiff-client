export function recipeAttentionSizes(provider: string): string {
  if (provider === 'metal_flash_hub') return '512 × 512, 384 × 512 or 512 × 384';
  if (provider === 'mps_slice_4') return '512 × 512 or 384 × 512';
  return provider === 'aiter_flash_hub' ? '512 × 512' : '';
}
