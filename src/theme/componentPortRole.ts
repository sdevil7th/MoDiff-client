import type { NodeParams } from '../stores/useNodeStore';
import { selectedConnectionRole } from '../workflow/connectionRoleSelector';
import { connectionTypes } from './connectionTypeCompatibility';

/** Components can share a wire type. Use their declared role for appearance only. */
export const componentStyles = {
  denoiser: { label: 'Denoiser', color: '#FB923C' },
  vae: { label: 'VAE', color: '#2DD4BF' },
  scheduler: { label: 'Scheduler', color: '#A3E635' },
  text_encoders: { label: 'Text encoders', color: '#A78BFA' },
  image_encoder: { label: 'Image encoder', color: '#60A5FA' },
  controlnet_component: { label: 'ControlNet', color: '#FB7185' },
  pipeline_components: { label: 'Pipeline components', color: '#CBD5E1' },
} as const;
export type ComponentRole = keyof typeof componentStyles;

const componentKeys: Readonly<Record<string, ComponentRole>> = {
  unet: 'denoiser',
  unet_out: 'denoiser',
  vae: 'vae',
  vae_out: 'vae',
  scheduler: 'scheduler',
  scheduler_in: 'scheduler',
  scheduler_out: 'scheduler',
  text_encoders: 'text_encoders',
  image_encoder: 'image_encoder',
  controlnet: 'controlnet_component',
};

export function componentPortRole(
  field: NodeParams | undefined,
  handle: string,
  params: Record<string, NodeParams>,
): ComponentRole | undefined {
  if (!field) return;
  const types = connectionTypes(field.type);
  if (types.length !== 1) return;
  if (types[0] === 'diffusers_modular_pipeline_components') return 'pipeline_components';
  if (types[0] !== 'diffusers_auto_model' && types[0] !== 'diffusers_auto_models') return;
  const accepted = field.signalCompatibility?.role;
  const role = field.connectionRoleSelector
    ? selectedConnectionRole(field.connectionRoleSelector, params)
    : (field.connectionRole ??
      (Array.isArray(accepted) ? (accepted.length === 1 ? accepted[0] : undefined) : accepted));
  if (role) return Object.prototype.hasOwnProperty.call(componentStyles, role) ? (role as ComponentRole) : undefined;
  if (accepted || field.connectionRoleSelector) return;
  // Older recipes and optional override inputs can lack role metadata. Projected
  // sockets retain their original field id even if the author renames the port.
  const binding = field.fieldOptions?.blockBindingV2 as { fieldOrPortId?: unknown } | undefined;
  const key = typeof binding?.fieldOrPortId === 'string' ? binding.fieldOrPortId : handle;
  return Object.prototype.hasOwnProperty.call(componentKeys, key) ? componentKeys[key] : undefined;
}
