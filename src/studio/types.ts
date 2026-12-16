import type {
  OptionalRuntimeRequirement,
  StudioExpertCudaPolicy,
  StudioExpertMpsPolicy,
  StudioExpertQuantizationPolicy,
} from './optionalRuntimes';

export type StudioMode =
  | 'unconditional_image'
  | 'depth_estimation'
  | 'text_generation'
  | 'image_to_text'
  | 'speech_to_text'
  | 'speech_translation'
  | 'text_to_image'
  | 'image_to_image'
  | 'inpainting'
  | 'modular_text_to_image'
  | 'modular_image_to_image'
  | 'modular_inpainting'
  | 'edit_image'
  | 'multi_image_reference_edit'
  | 'inpaint'
  | 'outpaint'
  | 'control_image'
  | 'control_edit_image'
  | 'control_inpaint'
  | 'control_union_image'
  | 'control_union_edit_image'
  | 'control_union_inpaint'
  | 'ip_adapter_image'
  | 'ip_adapter_edit_image'
  | 'ip_adapter_inpaint'
  | 'ip_adapter_control_image'
  | 'ip_adapter_control_edit_image'
  | 'ip_adapter_control_inpaint'
  | 'ip_adapter_control_union_image'
  | 'ip_adapter_control_union_edit_image'
  | 'ip_adapter_control_union_inpaint'
  | 'layer_decomposition'
  | 'text_to_video'
  | 'image_to_video'
  | 'single_image_to_video'
  | 'video_to_video'
  | 'text_to_video_with_audio'
  | 'first_last_frame_to_video_with_audio'
  | 'reference_to_video_with_audio'
  | 'image_to_video_with_audio'
  | 'video_to_video_with_audio'
  | 'video_inpaint'
  | 'video_outpaint'
  | 'reference_to_video'
  | 'in_context_to_video'
  | 'control_to_video'
  | 'control_video_to_video'
  | 'video_color_edit'
  | 'character_animate'
  | 'character_replace'
  | 'text_to_audio'
  | 'audio_variation'
  | 'audio_continuation'
  | 'audio_repaint'
  | 'audio_trim'
  | 'audio_join'
  | 'audio_loudness_match'
  | 'text_select'
  | 'data_conversion'
  | 'graph_utility'
  | 'text_to_3d'
  | 'image_to_3d'
  | 'image_adjustment'
  | 'image_filter'
  | 'image_crop'
  | 'image_upscale'
  | 'image_stitch'
  | 'image_tile'
  | 'image_channels'
  | 'mask_composite'
  | 'video_frame_extract'
  | 'frame_interpolation'
  | 'video_stitch'
  | 'video_trim'
  | 'video_reverse'
  | 'video_tile'
  | 'video_upscale'
  | 'advanced_workflow';

export type StudioModelType =
  | 'AnimaModularPipeline'
  | 'HeliosModularPipeline'
  | 'HeliosPyramidModularPipeline'
  | 'HeliosPyramidDistilledModularPipeline'
  | 'HunyuanVideo15ModularPipeline'
  | 'Cosmos3DistilledModularPipeline'
  | 'Cosmos3OmniModularPipeline'
  | 'MiniMaxH3ModularPipeline'
  | 'MiniMaxH3ImageModularPipeline'
  | 'PikaH3FlexModularPipeline'
  | 'WanAnimate2ModularPipeline'
  | 'WanAnimate2DistilledModularPipeline'
  | 'DDPMPipeline'
  | 'DDIMPipeline'
  | 'ConsistencyModelPipeline'
  | 'StableDiffusionPipeline'
  | 'LatentConsistencyModelPipeline'
  | 'StableDiffusionPAGPipeline'
  | 'MarigoldDepthPipeline'
  | 'HuggingFaceTextGenerationModel'
  | 'HuggingFaceImageTextToTextModel'
  | 'HuggingFaceAnyToAnyModel'
  | 'HuggingFaceSpeechRecognitionModel'
  | 'HuggingFaceCTCSpeechRecognitionModel'
  | 'ZImageModularPipeline'
  | 'StableDiffusionXLModularPipeline'
  | 'QwenImageModularPipeline'
  | 'QwenImageEditModularPipeline'
  | 'QwenImageEditPlusModularPipeline'
  | 'QwenImageEditPipeline'
  | 'QwenImageEditPlusPipeline'
  | 'QwenImageLayeredModularPipeline'
  | 'QwenImageControlNetPipeline'
  | 'QwenImageLayeredPipeline'
  | 'ZImageInpaintPipeline'
  | 'WanVACEPipeline'
  | 'WanVideoPipeline'
  | 'WanModularPipeline'
  | 'WanImageToVideoPipeline'
  | 'WanTI2VPipeline'
  | 'Wan22Pipeline'
  | 'Wan22ModularPipeline'
  | 'Wan22Image2VideoModularPipeline'
  | 'WanAnimatePipeline'
  | 'WanImage2VideoModularPipeline'
  | 'LTXVideoPipeline'
  | 'LTXModularPipeline'
  | 'LTXI2VLongMultiPromptPipeline'
  | 'LTX2ConditionPipeline'
  | 'LTX2ModularPipeline'
  | 'LTX2Pipeline'
  | 'HunyuanVideoFramepackPipeline'
  | 'StableVideoDiffusionPipeline'
  | 'AnimateDiffPipeline'
  | 'AnimateDiffPAGPipeline'
  | 'AnimateDiffVideoToVideoPipeline'
  | 'AnimateDiffControlNetPipeline'
  | 'AnimateDiffVideoToVideoControlNetPipeline'
  | 'AnimateLCMPipeline'
  | 'CogVideoXPipeline'
  | 'CogVideoXVideoToVideoPipeline'
  | 'AllegroPipeline'
  | 'LattePipeline'
  | 'MochiPipeline'
  | 'SanaVideoPipeline'
  | 'SanaImageToVideoPipeline'
  | 'AceStepAudioPipeline'
  | 'StableAudioPipeline'
  | 'MiniMaxMusic3ModularPipeline'
  | 'LongCatAudioDiTPipeline'
  | 'AudioLDM2Pipeline'
  | 'ShapEPipeline'
  | 'FluxSchnellPipeline'
  | 'FluxDevPipeline'
  | 'FluxKreaPipeline'
  | 'FluxKontextPipeline'
  | 'FluxKontextInpaintPipeline'
  | 'FluxFillPipeline'
  | 'FluxDepthPipeline'
  | 'FluxCannyPipeline'
  | 'FluxReduxPipeline'
  | 'Flux2KleinPipeline'
  | 'FluxModularPipeline'
  | 'FluxKontextModularPipeline'
  | 'Flux2KleinModularPipeline'
  | 'Flux2KleinBaseModularPipeline'
  | 'Flux2ModularPipeline'
  | 'Flux2KleinInpaintPipeline'
  | 'StableDiffusionXLPipeline'
  | 'StableDiffusionXLTurboPipeline'
  | 'StableDiffusionXLInstructPix2PixPipeline'
  | 'StableDiffusionXLControlNetPipeline'
  | 'HunyuanDiTPipeline'
  | 'HunyuanDiTPAGPipeline'
  | 'HunyuanDiTControlNetPipeline'
  | 'StableDiffusionXLAdapterPipeline'
  | 'StableDiffusionXLPAGPipeline'
  | 'PixArtSigmaPipeline'
  | 'PixArtSigmaPAGPipeline'
  | 'Kandinsky3Pipeline'
  | 'LongCatImagePipeline'
  | 'LongCatImageEditPipeline'
  | 'LuminaPipeline'
  | 'Lumina2Pipeline'
  | 'OmniGenPipeline'
  | 'OvisImagePipeline'
  | 'PRXPipeline'
  | 'NucleusMoEImagePipeline'
  | 'AuraFlowPipeline'
  | 'ChromaPipeline'
  | 'ChromaImg2ImgPipeline'
  | 'ChromaInpaintPipeline'
  | 'CogView3PlusPipeline'
  | 'CogView4Pipeline'
  | 'ErnieImagePipeline'
  | 'ErnieImageModularPipeline'
  | 'GlmImagePipeline'
  | 'JoyImageEditPipeline'
  | 'JoyImageEditPlusPipeline'
  | 'SanaPipeline'
  | 'SanaPAGPipeline'
  | 'SanaSprintPipeline'
  | 'DreamLitePipeline'
  | 'DreamLiteMobilePipeline'
  | 'BuiltinAudioOperation'
  | 'BuiltinDataOperation'
  | 'BuiltinImageOperation'
  | 'BuiltinVideoOperation'
  | 'SpandrelVideoUpscale'
  | 'SpandrelImageUpscale'
  | 'Flux3ModularPipeline'
  | 'Flux3DistilledModularPipeline';

export type StudioAspectRatio = '1:1' | '4:3' | '3:4' | '16:9' | '9:16' | 'custom';
export type StudioQuantizationMode = 'none' | 'bnb_4bit' | 'bnb_8bit' | 'quanto_float8' | 'torchao_float8';
export type StudioOffloadMode = 'none' | 'model_cpu' | 'sequential_cpu' | 'group_cpu' | 'group_disk';
export type StudioResourceMode = 'auto' | 'expert';
/** Global editing preference; independent of the workflow's execution policy. */

export type StudioPresetId =
  | 'fast'
  | 'balanced'
  | 'quality'
  | 'text_accuracy'
  | 'low_vram'
  | 'video_preview'
  | 'video_balanced'
  | 'video_quality'
  | 'wan_i2v_quality'
  | 'wan_t2v_13b_quality'
  | 'wan_ti2v_quality'
  | 'video_low_vram'
  | 'ltx_video_balanced'
  | 'portrait_video'
  | 'color_preserve_edit'
  | 'audio_fast'
  | 'audio_balanced'
  | 'audio_continuation'
  | 'audio_variation'
  | 'flux_fast'
  | 'flux_quality'
  | 'flux_kontext'
  | 'flux_fill'
  | 'flux_control';

export type StudioTemplateId =
  | 'alpine_lake_in_oils'
  | 'ddim_cifar10_preview'
  | 'ddpm_cifar32_technical_preview'
  | 'consistency_64_technical_preview'
  | 'shap_e_traffic_cone_turntable'
  | 'pixart_sigma_terracotta_herbs'
  | 'pixart_sigma_pag_pink_mascot'
  | 'sdxl_clear_cobalt_backdrop'
  | 'sdxl_turbo_orange_caps'
  | 'whisper_small_an_open_door'
  | 'smolvlm_red_triangle'
  | 'kandinsky3_ginkgo_on_slate'
  | 'chroma_terracotta_and_blue'
  | 'audioldm2_wind_through_high_pines'
  | 'stable_audio_glass_roof_rain'
  | 'stable_video_lighthouse_headland'
  | 'longcat_last_tram_at_dusk'
  | 'qwen_layered_sunset_and_peaks'
  | 'wan_a14b_cloudbreak_over_the_ridges'
  | 'wan_flf_blue_hour_at_the_tram_shelter'
  | 'cogvideox_mossy_mountain_stream'
  | 'cogvideox_red_tram_model_railway'
  | 'sana_tidal_pool_on_black_basalt'
  | 'joyimage_herbarium_rainy_porthole'
  | 'longcat_florist_end_of_lane'
  | 'kandinsky3_smoked_glass_on_limestone'
  | 'longcat_clear_glass_at_the_bookshop'
  | 'qwen_2511_pale_amber_on_limestone'
  | 'qwen_cobalt_on_charcoal_slate'
  | 'joy_plus_lavender_on_limestone'
  | 'omnigen_cobalt_against_soft_apricot'
  | 'flux_klein_alpine_lake_panorama'
  | 'zimage_rocky_glacial_shores'
  | 'qwen_bookshop_gouache'
  | 'kontext_wide_water_alpine_ridge'
  | 'chroma_alpine_block_print'
  | 'joyimage_base_cobalt_paper_band'
  | 'sdxl_blue_glass_on_linen'
  | 'qwen_2512_cobalt_backdrop_repair'
  | 'flux1_dev_limestone_studio_scratch_repair'
  | 'zimage_seamless_cobalt_backdrop'
  | 'sdxl_pag_cobalt_wall'
  | 'flux_klein_open_glacial_lake'
  | 'sd15_control_cobalt_handmade_paper'
  | 'sd15_control_cobalt_studio_wall_repair'
  | 'sd15_pag_control_wall_repair'
  | 'sdxl_pag_snow_cabin'
  | 'flux_canny_clean_backdrop'
  | 'flux_canny_black_ink_cube'
  | 'flux_depth_marine_bow_repair'
  | 'flux_depth_marine_teal_bow_edit'
  | 'sdxl_control_golden_boathouse'
  | 'qwen_2511_terracotta_material_transfer'
  | 'joy_plus_terracotta_on_limestone'
  | 'omnigen_red_enamel_folded_linen'
  | 'mochi_surf_over_dark_pebbles'
  | 'animatediff_ivory_balloon_blue_mountains'
  | 'animatediff_red_tram_through_snow'
  | 'sana_i2v_blue_hour_above_rice_terraces'
  | 'sana_video_water_terraces_before_sunrise'
  | 'animatediff_red_tram_in_watercolor'
  | 'allegro_basalt_shore_at_dawn'
  | 'animatediff_candlelight_behind_amber_glass'
  | 'wan_vace_amber_rings_after_rain'
  | 'wan_a14b_wind_across_pond'
  | 'wan_ti2v_subway_musician'
  | 'spandrel_tram_shelter_video_2x'
  | 'lumina2_larch_on_glacial_pond'
  | 'hunyuan_dit_coastal_lighthouse'
  | 'omnigen_tulips_after_rain'
  | 'hunyuan_pag_burgundy_knight'
  | 'chroma_restored_cobalt_backdrop'
  | 'sdxl_pix2pix_pale_amber_glass'
  | 'sd15_pag_mountain_lake_watercolor'
  | 'sd15_pag_cobalt_studio_repair'
  | 'zimage_golden_amber_glass'
  | 'sdxl_control_inpaint_warm_plaster'
  | 'sd15_canny_guided_green_glass'
  | 'hunyuan_dit_green_glass_study'
  | 'qwen_control_winter_cabin_blue_hour'
  | 'sd15_pag_canny_guided_glass'
  | 'sdxl_controlnet_glass_study_on_slate'
  | 'sdxl_canny_adapter_glass_study'
  | 'bookshop_at_blue_hour'
  | 'flowers_after_rain'
  | 'forest_ferns'
  | 'ochre_paper_pavilion'
  | 'quiet_current'
  | 'persimmon_glaze'
  | 'porcelain_on_slate_linen'
  | 'salt_marsh_from_above'
  | 'cobalt_jug_and_lemons'
  | 'copper_hour_dunes'
  | 'glasshouse_rain'
  | 'pomegranate_on_blue_linen'
  | 'canal_lantern_in_warm_light'
  | 'the_glasshouse_seed_tray'
  | 'quiet_kiln_at_daybreak'
  | 'restoring_the_studio_backdrop'
  | 'janus_reykjavik_travel_note'
  | 'janus_red_triangle_caption'
  | 'janus_red_enamel_teapot'
  | 'lumina_opal_pendant_in_limestone'
  | 'marigold_depth_synthetic_ramp'
  | 'smollm2_rain_gauge'
  | 'spandrel_x2_synthetic_gradient'
  | 'whisper_tiny_blue_cup_transcription'
  | 'wav2vec2_station_announcement'
  | 'lcm_dawn_alpine_lake'
  | 'sana_sprint_monochrome_tiger'
  | 'minimax_h3_image_old_town_cat'
  | 'flux3_klein_fp8r512_text_to_image'
  | 'flux3_klein_fp8r512_single_reference_edit'
  | 'flux3_klein_fp8r512_multi_reference_edit'
  | 'flux3_klein_fp8r512_raw_coordinate_prompt'
  | 'flux3_klein_fp8r512_lora_style'
  | 'flux3_klein_base_fp8r512_text_to_image'
  | 'flux3_klein_base_fp8r512_single_reference_edit'
  | 'flux3_klein_base_fp8r512_multi_reference_edit'
  | 'flux3_klein_base_fp8r512_raw_coordinate_prompt'
  | 'flux3_klein_base_fp8r512_lora_style'
  | 'z_image_quick_concept'
  | 'z_image_product_mockup'
  | 'z_image_poster'
  | 'z_image_lora_style'
  | 'qwen_text_rendering'
  | 'qwen_poster_logo_text'
  | 'qwen_product_mockup'
  | 'qwen_low_vram_text_rendering'
  | 'qwen_low_vram_product_concept'
  | 'qwen_low_vram_poster_layout'
  | 'qwen_control_image_layout'
  | 'z_image_cinematic_contact_sheet'
  | 'qwen_product_ad_composite'
  | 'qwen_product_relight'
  | 'qwen_packaging_dieline'
  | 'qwen_character_angles'
  | 'qwen_tile_extract'
  | 'qwen_logo_texture'
  | 'qwen_layered_portrait'
  | 'qwen_outpaint_aspect_template'
  | 'qwen_inpaint_object_replace'
  | 'character_edit'
  | 'qwen_edit_strength_sweep'
  | 'reference_fusion'
  | 'qwen_multi_reference_product'
  | 'qwen_inpaint_mask_draft'
  | 'layer_decomposition'
  | 'qwen_upscale_finish'
  | 'qwen_outpaint_draft'
  | 'low_vram'
  | 'fast_lora'
  | 'high_quality'
  | 'wan_vace_cinematic_text_to_video'
  | 'wan_vace_direct_text_to_video'
  | 'wan_vace_animate_product_still'
  | 'wan_vace_video_color_grade'
  | 'wan_vace_masked_object_replace'
  | 'wan_vace_outpaint_reframe'
  | 'wan_vace_reference_motion'
  | 'wan_vace_grayscale_control'
  | 'wan_animate_glasshouse_keeper'
  | 'animatediff_pag_snowmelt_over_river_stones'
  | 'ltx2_surf_below_the_breakwater'
  | 'ltx2_kiln_at_first_light'
  | 'ltx2_glasshouse_drip'
  | 'wan_animate_signal_through_the_rain'
  | 'latte_water_folding_over_slate'
  | 'chroma_copper_medallion_outpaint'
  | 'ltx2_enamel_teapot_window_light'
  | 'ltx2_moss_and_basalt'
  | 'sdxl_pag_lighthouse_in_graphite'
  | 'flux_dev_forest_green_teapot'
  | 'animatelcm_sunlit_surf'
  | 'flux_kontext_bookshop_clear_glass'
  | 'sdxl_pag_two_tier_cobalt_glass'
  | 'wan_vace_amber_glass_stabilized'
  | 'ltx_long_wind_and_tide_at_the_headland'
  | 'ace_step_text_to_audio'
  | 'minimax_music3_chamber_pop'
  | 'ace_step_audio_variation'
  | 'ace_step_audio_continuation'
  | 'ace_step_audio_repaint'
  | 'ace_step_chinese_new_year_lora'
  | 'ace_step_custom_lora'
  | 'flux_schnell_text_to_image'
  | 'flux_dev_expert_text_to_image'
  | 'flux_lora_cinematic_octane_3d'
  | 'flux_lora_ghibli_story'
  | 'flux_lora_oil_painting'
  | 'flux_lora_film_noir'
  | 'flux_lora_retro_comic'
  | 'flux_lora_watercolor'
  | 'flux_lora_paper_cutout'
  | 'flux_lora_photoreal_documentary'
  | 'flux_kontext_edit'
  | 'flux_fill_inpaint'
  | 'flux_control_canny'
  | 'flux_krea_text_to_image'
  | 'flux_kontext_multi_reference'
  | 'flux_fill_outpaint'
  | 'flux_depth_control'
  | 'flux_redux_edit'
  | 'flux_redux_multi_reference'
  | 'flux2_klein_text_to_image'
  | 'flux2_dev_text_to_image'
  | 'cosmos3_super_text_to_image'
  | 'flux2_klein_edit'
  | 'flux2_klein_multi_reference'
  | 'wan_vace_video_to_video'
  | 'ltx_video_text_to_video'
  | 'ltx_video_image_to_video'
  | 'ltx_video_video_to_video'
  | 'ltx_video_multi_reference'
  | 'ltx_video_long_showcase'
  | 'wan_video_long_showcase'
  | 'wan_22_i2v_seed_vault'
  | 'wan_21_t2v_13b_seed_vault'
  | 'wan_22_ti2v_5b_seed_vault'
  | 'ltx_video_animated_story'
  | 'ace_step_lyric_music_video'
  | 'qwen_edit_plus_single_image';

export type WorkspacePanelTab =
  'studio' | 'compatibility' | 'gallery' | 'queue' | 'setup' | 'share' | 'app' | 'blueprints' | 'block';

export type StudioResourcePreference = 'recommended' | 'best_quality' | 'faster' | 'lowest_memory';

export type FocusedModelManagerTarget = {
  modelType?: StudioModelType;
  repo?: string;
  requirementId?: string;
  label?: string;
  source?: 'studio' | 'setup' | 'template' | 'workflow' | 'graph' | 'models';
};

export type RunReadinessIssueSeverity = 'error' | 'warning' | 'info' | 'success';
export type RunReadinessIssueCategory =
  | 'environment'
  | 'package'
  | 'backend'
  | 'model'
  | 'model_integrity'
  | 'hardware_fit'
  | 'asset'
  | 'graph'
  | 'user_input';

export type RunReadinessIssueAction =
  | 'install_model'
  | 'open_setup'
  | 'refresh_cache'
  | 'select_image'
  | 'apply_low_vram_preset'
  | 'switch_to_z_image'
  | 'cleanup_gpu'
  | 'open_model_manager'
  | 'detach_graph'
  | 'edit_studio_field'
  | 'open_resources'
  | 'inspect_node';

export type RunReadinessIssue = {
  /** Lowered identity is separate from the visible inspection target. */
  missingInput?: readonly [nodeId: string, field: string];
  inputAction?: string;
  id: string;
  code?: string;
  category: RunReadinessIssueCategory;
  severity: RunReadinessIssueSeverity;
  nodeId?: string;
  /** Visible field/socket to highlight when a diagnostic has an exact target. */
  fieldId?: string;
  /** Backend-declared alternatives for the selected execution profile, not install consent. */
  runtimeProfileIds?: string[];
  repoId?: string;
  /** Exact Hugging Face Hub snapshot request; never a direct file URL. */
  installOptions?: {
    revision?: string;
    files?: string[];
    repair?: boolean;
  };
  modelPath?: string;
  message: string;
  details?: string;
  blocking: boolean;
  action?: RunReadinessIssueAction;
};

export type RunReadinessDecisionState = 'preparing' | 'blocked' | 'ready_with_warnings' | 'ready';

export type RunReadinessDecision = {
  state: RunReadinessDecisionState;
  issues: RunReadinessIssue[];
  blockingIssues: RunReadinessIssue[];
  warningIssues: RunReadinessIssue[];
  primaryIssue: RunReadinessIssue | null;
  canRun: boolean;
  title: string;
  message: string;
};

export type GraphInspectionSummary = {
  nodeCount: number;
  enabledExecutableCount: number;
  outputNodeIds: string[];
  connectedOutputNodeIds: string[];
  outputPathCount: number;
  outputRefs: Array<{
    nodeId: string;
    nodeLabel?: string;
    connected: boolean;
  }>;
  modelRefs: Array<{
    nodeId: string;
    nodeLabel?: string;
    kind: 'repo' | 'path';
    value: string;
    paramKey: string;
  }>;
  /** Display-only identity of a single literal selector in the executable graph. */
  declaredTask?: string;
  declaredModel?: { pipeline: string; repo: string; profileId: string };
  blockingIssues: RunReadinessIssue[];
};

export type RuntimeFailure = {
  id: string;
  taskId?: string | null;
  clientRunId?: string | null;
  workflowTabId?: string | null;
  runInputHash?: string | null;
  nodeId?: string | null;
  nodeName?: string | null;
  message: string;
  exceptionType?: string | null;
  category?: string | null;
  errorCode?: string | null;
  recoveryHint?: string | null;
  traceback?: string | null;
  oom?: boolean;
  memorySummary?: string | null;
  cudaMemorySnapshot?: RuntimeCudaMemorySnapshot | null;
  gpuProcesses?: RuntimeGpuProcessSnapshot | null;
  runtimeHints?: Record<string, unknown> | null;
  runtimeBudget?: Record<string, unknown> | null;
  loaderDiagnostics?: Record<string, unknown> | null;
  createdAt: number;
};

export type RuntimeCudaMemoryDeviceSnapshot = {
  index?: number;
  name?: string;
  free_bytes?: number;
  total_bytes?: number;
  allocated_bytes?: number;
  reserved_bytes?: number;
  max_allocated_bytes?: number;
  max_reserved_bytes?: number;
  [key: string]: unknown;
};

export type RuntimeCudaMemorySnapshot = {
  available?: boolean;
  device_count?: number;
  devices?: RuntimeCudaMemoryDeviceSnapshot[];
  device_name?: string;
  free_bytes?: number;
  total_bytes?: number;
  allocated_bytes?: number;
  reserved_bytes?: number;
  error?: string;
  [key: string]: unknown;
};

export type RuntimeGpuProcessSnapshot = {
  available?: boolean;
  reason?: string;
  gpus?: Array<{
    index?: number | string | null;
    name?: string;
    memory_used_mb?: number | null;
    memory_free_mb?: number | null;
    memory_total_mb?: number | null;
    [key: string]: unknown;
  }>;
  processes?: Array<{
    gpu_uuid?: string;
    pid?: number | null;
    process_name?: string;
    used_memory_mb?: number | null;
    [key: string]: unknown;
  }>;
  gpu_query_error?: string;
  process_query_error?: string;
  [key: string]: unknown;
};

export type StudioGraphRole =
  | 'models'
  | 'qwenQuantization'
  | 'qwenPipeline'
  | 'qwenGenerate'
  | 'qwenInpaintPipeline'
  | 'qwenOutpaintCanvas'
  | 'outpaintCanvas'
  | 'qwenInpaint'
  | 'prompt'
  | 'promptEnhance'
  | 'beforeEncode'
  | 'textEncode'
  | 'duration'
  | 'conditionEncode'
  | 'referenceEncode'
  | 'denoise'
  | 'decode'
  | 'afterDecode'
  | 'preview'
  | 'loadImage'
  | 'controlPreprocessor'
  | 'loadControlImage'
  | 'loadMask'
  | 'applyMask'
  | 'imageEmbeddings'
  | 'imageEncode'
  | 'videoEncode'
  | 'loadLastImage'
  | 'controlnetModel'
  | 'controlnet'
  | 'loadIPAdapterImage'
  | 'guider'
  | 'ipAdapter'
  | 'diffusersQuantization'
  | 'diffusersRecipe'
  | 'wanPipeline'
  | 'loadVideo'
  | 'loadControlVideo'
  | 'loadMaskVideo'
  | 'loadPoseVideo'
  | 'loadFaceVideo'
  | 'loadBackgroundVideo'
  | 'normalizeVideo'
  | 'normalizeControlVideo'
  | 'alignMaskVideo'
  | 'videoColor'
  | 'wanGenerate'
  | 'videoExport'
  | 'diffusersImagePipeline'
  | 'diffusersImageGenerate'
  | 'diffusersUnconditionalGenerate'
  | 'diffusersPredictMap'
  | 'diffusersImageEdit'
  | 'diffusersImageInpaint'
  | 'diffusersImageControl'
  | 'diffusersImageControlEdit'
  | 'diffusersImageControlInpaint'
  | 'diffusersImageLayerDecompose'
  | 'loadAdapter'
  | 'loadAudio'
  | 'loadReferenceAudio'
  | 'audioPipeline'
  | 'audioGenerate'
  | 'audioLoudnessMatch'
  | 'audioJoin'
  | 'audioOperation'
  | 'audioExport'
  | 'dataOperation'
  | 'dataPreview'
  | 'dataExport'
  | 'diffusersThreeDPipeline'
  | 'diffusersThreeDGenerate'
  | 'speechModel'
  | 'transcribeAudio'
  | 'transcriptPreview'
  | 'transformersTextModel'
  | 'transformersTextGenerate'
  | 'transformersImageTextModel'
  | 'transformersImageTextGenerate'
  | 'transformersAnyToAnyModel'
  | 'transformersAnyToAnyGenerate'
  | 'transformersTextPreview'
  | 'imageOperation'
  | 'imageUpscaler'
  | 'videoOperation'
  | 'videoUpscaler';

export type StudioGraphBinding = {
  mode: StudioMode;
  modelType: StudioModelType;
  nodes: Partial<Record<StudioGraphRole, string>>;
  managedNodeIds: string[];
  managedEdgeIds: string[];
  fingerprint: string;
  executionSpec?: {
    schemaVersion: 1;
    id: string;
    contentHash: string;
    executionProfileId: string;
  };
  controlled?: {
    schemaVersion: 1;
    contractRevision: 1;
    contractIds: import('./controlledWorkflowContracts').ControlledGraphContractId[];
  };
  finalizationProof?:
    | {
        schemaVersion: 2;
        shapeKey: string;
        fieldSchemaHash: string;
        edgeSpecHash: string;
        finalizedAt: number;
      }
    | {
        schemaVersion: 3;
        canonicalizationVersion: 1;
        contractRevision: 1;
        shapeKey: string;
        fieldSchemaHash: string;
        managedGraphHash: string;
        contractIds: import('./controlledWorkflowContracts').ControlledGraphContractId[];
        finalizedAt: number;
      };
  finalizationProofInvalid?: true;
  createdAt: number;
  updatedAt: number;
};

export type StudioGraphFinalizationState = {
  status: 'idle' | 'pending' | 'complete' | 'warning' | 'error';
  bindingFingerprint: string | null;
  startedAt: number | null;
  skeletonMs?: number;
  finalizedAt?: number;
  finalizationMs?: number;
  timedOutGroups: string[];
  managedEdgeCount: number;
  message?: string | null;
};

export type AutoFieldOverride = {
  schemaVersion: 1;
  nodeId: string;
  fieldKey: string;
  formKey?: keyof StudioFormState;
  value: unknown;
  updatedAt: number;
};

export type OptionDescriptor = {
  schemaVersion: 1;
  value: string;
  label: string;
  group?: string;
  compatibility: 'compatible' | 'incompatible' | 'unknown';
  availability: 'installed' | 'remote' | 'unavailable';
  disabledReason?: string;
  installationState: 'installed' | 'installable' | 'installing' | 'missing' | 'unavailable';
  dependencies?: Record<string, string | number | boolean | null>;
};

export type ExecutionProgress = {
  schemaVersion: 1;
  status?: 'queued' | 'running' | 'completed' | 'cached' | 'failed' | 'cancelled' | 'succeeded';
  phase?: string;
  message?: string;
  component?: string;
  shard?: { current: number; total: number };
  step?: { current: number; total: number; averageSeconds?: number; etaSeconds?: number };
  elapsedSeconds?: number;
  attemptIndex?: number;
  lastHeartbeatAt?: number;
  resourceSnapshot?: unknown;
  phaseTimings?: Record<string, number>;
};

export type OutputSummary = {
  schemaVersion: 1;
  status: 'waiting' | 'encoding' | 'encoded' | 'cached' | 'failed';
  sourceUrl?: string;
  shape?: number[];
  dtype?: string;
  device?: string;
  elapsedSeconds?: number;
  updatedAt: number;
};

export type ComparisonCapability = {
  schemaVersion: 1;
  sourceNodeIds: string[];
  outputNodeId: string;
  selectedSourceNodeId?: string;
};

export type WorkflowTabSnapshot = {
  nodes: unknown[];
  edges: unknown[];
  viewport?: unknown;
  studioForm: StudioFormState;
  studioGraphBinding: StudioGraphBinding | null;
  selectedMode: StudioMode;
  activeTemplateId: StudioTemplateId | null;
  sourceOutputId: string | null;
  pinnedGraphInputIds?: string[];
  autoFieldOverrides?: Record<string, AutoFieldOverride>;
  userBlocks?: UserBlockDefinition[];
};

export type WorkflowTab = {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  dirty: boolean;
  /** Missing on legacy documents, which remain saved. */
  intent?: 'draft' | 'saved';
  source?: 'new' | 'import' | 'template' | 'gallery' | 'manual';
  sourceLabel?: string;
  backendRevision?: number;
  snapshot: WorkflowTabSnapshot;
};

export type AppModeInputKind = 'studio-form' | 'graph-param';

export type AppModeInput = {
  id: string;
  kind: AppModeInputKind;
  label: string;
  formKey?: keyof StudioFormState;
  nodeId?: string;
  paramKey?: string;
};

export type AppModeOutput = {
  id: string;
  label: string;
  nodeId: string;
  fieldKey?: string;
};

export type AppModeConfig = {
  id: string;
  workflowTabId: string;
  name: string;
  exposedInputs: AppModeInput[];
  exposedOutputs: AppModeOutput[];
  createdAt: number;
  updatedAt: number;
};

export type WorkflowBlueprint = {
  id: string;
  name: string;
  nodes: unknown[];
  edges: unknown[];
  exposedInputs: AppModeInput[];
  exposedOutputs: AppModeOutput[];
  createdAt: number;
  updatedAt: number;
};

export type UserBlockPort = {
  id: string;
  label: string;
  nodeId: string;
  paramKey: string;
  type?: string | string[];
};

export type UserBlockDefinition = {
  id: string;
  name: string;
  version: 1;
  nodes: unknown[];
  edges: unknown[];
  inputs: UserBlockPort[];
  outputs: UserBlockPort[];
  exposedParams: AppModeInput[];
  createdAt: number;
  updatedAt: number;
  origin?: {
    schemaVersion: 1;
    kind: 'hugging_face_cluster_fork' | 'hugging_face_hub_import';
    provider: 'diffusers' | 'transformers';
    definitionId?: string;
    libraryRevision?: string;
    contentHash?: string;
    pipelineClass?: string;
    workflowId?: string;
    rootBlockDefinitionId?: string;
    blockContractHash?: string;
    compositionKind?: 'modiff_graph_snapshot' | 'reviewed_modular_blocks';
    admissionId?: string;
    repo?: string;
    revision?: string;
    importedAt: number;
  };
};

export type StudioFormState = {
  mode: StudioMode;
  modelType: StudioModelType;
  /** Exact reviewed same-pipeline artifact selected by a registered Block instance. */
  modelRepo?: string;
  prompt: string;
  negativePrompt: string;
  aspectRatio: StudioAspectRatio;
  width: number;
  height: number;
  seed: number;
  randomSeed: boolean;
  steps: number;
  guidanceScale: number;
  pagScale: number;
  pagAdaptiveScale: number;
  processingResolution: number;
  matchInputResolution: boolean;
  batchSize: number;
  eta: number;
  classLabel: number;
  resourceMode: StudioResourceMode;
  resourcePreference?: StudioResourcePreference;
  confirmedCommunityArtifact?: string;
  dtype: 'float32' | 'float16' | 'bfloat16';
  quantizationMode: StudioQuantizationMode;
  /** Immutable storage format; omission is historical native, null is a blocked saved value. */
  weightFormat?: import('./weightFormat').StudioWeightFormat | null;
  device: string;
  autoOffload: boolean;
  offloadMode: StudioOffloadMode;
  trustRemoteCode: boolean;
  strength: number;
  layers: number;
  outpaintLeft: number;
  outpaintRight: number;
  outpaintTop: number;
  outpaintBottom: number;
  outpaintOverlap: number;
  outpaintFeather: number;
  outpaintFillColor: string;
  alphaMode: 'ignore' | 'add alpha' | 'remove alpha';
  referenceImages: string[];
  referenceVideos: string[];
  maskImage: string;
  /** Optional authored crop padding for an image task that declares the field. */
  paddingMaskCrop?: number | null;
  controlImage: string;
  controlMode: number;
  ipAdapterImage: string;
  ipAdapterScale: number;
  sourceVideo: string;
  maskVideo: string;
  controlVideo: string;
  poseVideo?: string;
  faceVideo?: string;
  backgroundVideo?: string;
  sourceAudio: string;
  referenceAudio: string;
  speechLanguage: string;
  speechTimestamps: 'none' | 'segment' | 'word';
  speechChunkSeconds: number;
  speechStrideSeconds: number;
  lyrics: string;
  audioDuration: number;
  extensionDuration: number;
  vocalLanguage: string;
  repaintingStart: number;
  repaintingEnd: number;
  audioCoverStrength: number;
  shift: number;
  bpm: number;
  keyscale: string;
  timesignature: string;
  numFrames: number;
  fps: number;
  conditioningScale: number;
  guidanceScale2: number;
  outputType: 'pil' | 'np' | 'pt';
  maxSequenceLength: number;
  attentionKwargsJson: string;
  /** Campaign / expert override for diffusersRecipe.attention_backend (e.g. _native_math). */
  attentionBackend?: string;
};

export type StudioInpaintContractStatus = {
  available: boolean;
  status: 'supported' | 'blocked' | 'unknown';
  reason: string;
  source: string;
  checkedInputs?: Record<string, string[]>;
  missingInputs?: string[];
};

/** Selected-profile graph authoring permission; not runtime or Auto qualification. */
export type StudioImageAdapterAuthoringPolicy = {
  schemaVersion: 1;
  mediaKind: 'image';
  adapterNodeKey: 'modules.ModularDiffusers.Lora' | 'modules.DiffusersImage.LoadAdapter';
  tasks: string[];
  maxOwnedAdapters: number;
  repositoryRevisions: Array<{ repo: string; revision: string }>;
  /** Exact declared effective controls for Add/Move; Remove remains structural recovery. */
  requiredControls?: Record<string, string | boolean | null>;
};

export type StudioAudioAdapterAuthoringPolicy = Omit<
  StudioImageAdapterAuthoringPolicy,
  'mediaKind' | 'adapterNodeKey' | 'maxOwnedAdapters'
> & {
  mediaKind: 'audio';
  adapterNodeKey: 'modules.DiffusersAudio.LoadAdapter';
  maxOwnedAdapters: 1;
};
export type StudioAdapterAuthoringPolicy = StudioImageAdapterAuthoringPolicy | StudioAudioAdapterAuthoringPolicy;

export type StudioExecutionProfile = {
  id: string;
  model_type: StudioModelType;
  modes: StudioMode[];
  loader_module: string;
  loader_action: string;
  execution_path: string;
  backend_path: string;
  pipeline_class: string;
  default_repo: string;
  fallback_repo?: string | null;
  compatible_repos?: string[];
  /** Current backend-reviewed immutable artifact pairs for selected adapter authoring. */
  repository_revisions?: Array<{ repo: string; revision: string }>;
  adapterAuthoring?: StudioAdapterAuthoringPolicy;
  quantizable_components: string[];
  default_quantized_components: string[];
  supported_offload_modes: StudioOffloadMode[];
  retry_offload_modes: StudioOffloadMode[];
  expert_quantization_modes?: Exclude<StudioQuantizationMode, 'none'>[];
  available_expert_quantization_modes?: Exclude<StudioQuantizationMode, 'none'>[];
  max_low_memory_side?: number | null;
  max_low_memory_steps?: number | null;
  live_proof: boolean;
  optional_runtime_delivery?: 'base' | 'optional_overlay';
  optional_runtime_platform_deliveries?: Array<{
    platform: 'linux' | 'macos' | 'windows';
    machine: 'arm64' | 'x86_64';
    delivery: 'base' | 'optional_overlay';
  }>;
  optional_runtime_profiles?: string[];
  /** Source-declared sealed Diffusers overlay; visibility does not grant execution. */
  required_diffusers_provider?: string;
  /** Explicit per-task editing offers; workflow metadata parsing validates these. */
  authoringRecipes?: readonly {
    executionProfileId: string;
    pipelineClass: string;
    task: string;
    authoringRecipeId: string;
    rawAuthoringRecipeId?: string;
    rawAuthoringRecipeChoices?: readonly { authoringRecipeId: string; label: string }[];
    layoutAuthoringRecipeChoices?: readonly { authoringRecipeId: string; label: string }[];
  }[];
  optionalRuntimeRequirement?: OptionalRuntimeRequirement;
  expert_cuda_policy?: StudioExpertCudaPolicy;
  expert_quantization_policy?: StudioExpertQuantizationPolicy;
  expert_mps_policy?: StudioExpertMpsPolicy;
};

export type StudioExecutionSpec = {
  schemaVersion: 1;
  canonicalizationVersion: 1;
  id: string;
  modelType: StudioModelType;
  mode: StudioMode;
  executionProfileId: string;
  loaderModule: string;
  loaderAction: string;
  executionPath: string;
  pipelineClass: string;
  defaultRepo: string;
  roles: Array<[StudioGraphRole, string, number, number]>;
  edges: Array<[StudioGraphRole, string, StudioGraphRole, string]>;
  bindings: Array<[StudioGraphRole, string, string]>;
  autoFields: string[];
  actions: [];
  /** Declared non-media sink roles retained for execution/audit side effects. */
  auxiliaryTerminalRoles?: StudioGraphRole[];
  /** Hash-covered dependency, identical to the selected execution profile. */
  requiredDiffusersProvider?: string;
  contentHash: string;
};

export type StudioTaskTemplateRequiredMedia = {
  kind: 'image' | 'video' | 'audio';
  field:
    | 'referenceImages'
    | 'lastImage'
    | 'maskImage'
    | 'controlImage'
    | 'sourceVideo'
    | 'referenceVideos'
    | 'maskVideo'
    | 'controlVideo'
    | 'poseVideo'
    | 'faceVideo'
    | 'backgroundVideo'
    | 'sourceAudio'
    | 'referenceAudio';
  minimumCount: number;
};

export type StudioTaskTemplateContract = {
  schemaVersion: 1;
  canonicalizationVersion: 1;
  id: string;
  modelType: StudioModelType;
  mode: StudioMode;
  mediaKind: 'image' | 'video' | 'audio' | 'json';
  executionProfileId: string;
  executionSpecId: string;
  executionSpecContentHash: string;
  loaderModule: string;
  loaderAction: string;
  loaderRole: StudioGraphRole;
  pipelineClass: string;
  defaultRepo: string;
  loaderRepositories: string[];
  requiredMedia: StudioTaskTemplateRequiredMedia[];
  auxiliaryTerminalRoles: StudioGraphRole[];
  output: {
    mediaKind: 'image' | 'video' | 'audio' | 'json';
    role: StudioGraphRole;
    nodeKey: string;
    inputHandle: string;
  };
  qualificationStatus: string;
  galleryEligible: boolean;
  contentHash: string;
};

export type StudioArtifactSelection = {
  modes: StudioMode[];
  repo: string;
  revision: string;
  downloadFiles: string[];
  label?: string;
};

export type StudioModelProfile = {
  modelType: StudioModelType;
  label: string;
  displayName: string;
  family:
    | 'Anima'
    | 'Helios'
    | 'HunyuanVideo 1.5'
    | 'Cosmos 3'
    | 'MiniMax H3'
    | 'MiniMax Image'
    | 'Z-Image'
    | 'Qwen Image'
    | 'Wan Video'
    | 'LTX Video'
    | 'Stable Video Diffusion'
    | 'AnimateDiff'
    | 'CogVideoX'
    | 'Allegro'
    | 'Latte'
    | 'Mochi'
    | 'SANA Video'
    | 'ACE Audio'
    | 'Stable Audio'
    | 'MiniMax Music 3'
    | 'LongCat AudioDiT'
    | 'AudioLDM2'
    | 'Shap-E'
    | 'FLUX Image'
    | 'Stable Diffusion XL'
    | 'Hunyuan-DiT'
    | 'DDPM'
    | 'DDIM'
    | 'Consistency Models'
    | 'Stable Diffusion 1.x'
    | 'Latent Consistency Models'
    | 'PixArt Sigma'
    | 'Kandinsky'
    | 'LongCat Image'
    | 'Lumina'
    | 'OmniGen'
    | 'Ovis Image'
    | 'PRX'
    | 'Nucleus Image'
    | 'AuraFlow'
    | 'Chroma'
    | 'CogView3'
    | 'CogView4'
    | 'ERNIE Image'
    | 'GLM-Image'
    | 'JoyAI Image'
    | 'Sana'
    | 'DreamLite'
    | 'Marigold'
    | 'SmolLM'
    | 'SmolVLM'
    | 'Janus'
    | 'Whisper'
    | 'Wav2Vec2'
    | 'Built-in Media'
    | 'Real-ESRGAN';
  catalogVisibility?: 'default' | 'workflowOnly' | 'internal';
  surfaceCategory?: 'Image' | 'Image Edit' | 'Control' | 'Video' | 'Audio' | 'Utility';
  runtimeKind?:
    | 'diffusers'
    | 'diffusers_accelerated'
    | 'experimental_diffusers'
    | 'transformers'
    | 'spandrel'
    | 'builtin'
    | 'unsupported';
  isDiffusersBacked?: boolean;
  acceleratorStrategy?: string;
  specializedReason?: string;
  defaultRepo: string;
  artifactLabel?: string;
  artifactKind?: 'model' | 'spandrel_upscaler' | 'builtin';
  artifactInstallRequired?: boolean;
  alternateArtifact?: string;
  defaultDtype: StudioFormState['dtype'];
  /** Backend-owned default for new drafts; never an execution-time override. */
  defaultWeightFormat?: 'native' | 'fp8r' | 'nvfp4';
  /** The reviewed loader enables VAE tiling regardless of its input recipe. */
  requiresVaeTiling?: boolean;
  defaultSize: { width: number; height: number; aspectRatio: StudioAspectRatio };
  recommendedSteps: number;
  recommendedGuidance: number;
  recommendedPagScale?: number;
  recommendedPagAdaptiveScale?: number;
  recommendedStrength?: number;
  recommendedMaxSequenceLength?: number;
  guidanceLabel: string;
  supportsNegativePrompt?: boolean;
  supportsPrompt?: boolean;
  supportsImageInput: boolean;
  supportsMask: boolean;
  supportsMultiImage: boolean;
  supportsControlImage: boolean;
  supportsLayers: boolean;
  supportsLora: boolean;
  supportsVideoInput?: boolean;
  supportsVideoMask?: boolean;
  supportsAudioInput?: boolean;
  outputKind?: 'image' | 'video' | 'audio' | 'json';
  outputMedia?: Array<'image' | 'video' | 'audio' | 'json'>;
  modeOutputKinds?: Partial<Record<StudioMode, 'image' | 'video' | 'audio' | 'json'>>;
  recommendedFrames?: number;
  recommendedFps?: number;
  recommendedDuration?: number;
  recommendedSampleRate?: number;
  conditioningScale?: number;
  layerCount?: { default: number; min: number; max: number };
  layerResolutions?: number[];
  inpaintContract?: StudioInpaintContractStatus;
  offloadSupport: {
    modes: StudioOffloadMode[];
    default: StudioOffloadMode;
    lowVram: StudioOffloadMode;
    emergency?: StudioOffloadMode;
  };
  lowVram: {
    dtype: StudioFormState['dtype'];
    quantizationMode?: StudioQuantizationMode;
    autoOffload: boolean;
    offloadMode?: StudioOffloadMode;
    steps: number;
    width?: number;
    height?: number;
    numFrames?: number;
  };
  modes: StudioMode[];
  additionalRequirements?: StudioModelRequirement[];
  modeRequirements?: Partial<Record<StudioMode, StudioModeRequirement>>;
  schemaVersion?: 2;
  mediaKind?: 'image' | 'video' | 'audio' | 'json';
  supportTier?: 'supported' | 'experimental';
  pipelineClasses?: string[];
  revisionCandidates?: string[];
  artifactSelections?: StudioArtifactSelection[];
  modeDefaults?: Partial<
    Record<
      StudioMode,
      Partial<Pick<StudioFormState, 'width' | 'height' | 'steps' | 'guidanceScale' | 'numFrames' | 'fps'>>
    >
  >;
  executionProfiles?: StudioExecutionProfile[];
  studioExecutionSpecs?: StudioExecutionSpec[];
  studioExecutionSpecSchemaVersion?: 1;
  studioExecutionSpecModes?: StudioMode[];
  taskTemplateContracts?: StudioTaskTemplateContract[];
  taskTemplateContractSchemaVersion?: 1;
  taskTemplateContractModes?: StudioMode[];
  runnableModes?: StudioMode[];
  executionStatus?: 'expert_only' | 'supported' | 'supported_with_model';
  qualificationStatus?: string;
  qualifiedModes?: StudioMode[];
  autoEligible?: boolean;
  templateEligible?: boolean;
  galleryEligible?: boolean;
  liveProof?: boolean;
  license?: string;
  licenseCompliance?: {
    state: 'product_and_user_review_required';
    codeLicense: string;
    weightsLicense: string;
    noticePath: string;
    useRestrictionsPresent: boolean;
    distributionAndHostedUseCarryDuties: boolean;
    sourceExecutable: boolean;
    liveExecutionQualified: boolean;
  };
  downloadFiles?: string[];
  inputContracts?: Partial<Record<StudioMode, StudioModeRequirement>>;
  optionalRuntimeRequirement?: OptionalRuntimeRequirement;
};

export type StudioModelRequirement = {
  id: string;
  label: string;
  repo: string;
  revision?: string;
  downloadFiles?: string[];
  kind: 'base' | 'controlnet' | 't2i_adapter' | 'adapter' | 'safety_checker';
  requiredForModes?: StudioMode[];
  description?: string;
};

export type StudioModeRequirement = {
  modelRequirements?: StudioModelRequirement[];
  requiredImages?: Array<'referenceImages' | 'lastImage' | 'maskImage' | 'controlImage' | 'ipAdapterImage'>;
  requiredVideos?: Array<
    'sourceVideo' | 'referenceVideos' | 'maskVideo' | 'controlVideo' | 'poseVideo' | 'faceVideo' | 'backgroundVideo'
  >;
  requiredAudio?: Array<'sourceAudio' | 'referenceAudio'>;
  minimumCounts?: Partial<
    Record<
      | 'referenceImages'
      | 'lastImage'
      | 'maskImage'
      | 'controlImage'
      | 'ipAdapterImage'
      | 'sourceVideo'
      | 'referenceVideos'
      | 'maskVideo'
      | 'controlVideo'
      | 'poseVideo'
      | 'faceVideo'
      | 'backgroundVideo'
      | 'sourceAudio'
      | 'referenceAudio',
      number
    >
  >;
  note?: string;
};

export type StudioPreset = {
  id: StudioPresetId;
  label: string;
  description: string;
  values: Partial<StudioFormState>;
  compatibleModes?: StudioMode[];
  compatibleModelTypes?: StudioModelType[];
};

export type TemplateMediaType = 'image' | 'video' | 'audio' | 'json';

export type TemplateExactnessStatus = 'unverified' | 'reviewed' | 'exact' | 'blocked' | 'non_exact';

export type StudioTemplateIntentGroup =
  | 'generate_image'
  | 'product_brand'
  | 'typography_poster'
  | 'edit_image'
  | 'reference_control'
  | 'audio'
  | 'video'
  | 'adapters'
  | 'upscale'
  | 'performance'
  | 'utility'
  | 'planning';

export type StudioTemplateWorkflowBlock =
  | 'lora'
  | 'upscaler'
  | 'masked_composite'
  | 'video_masked_composite'
  | 'video_sequence'
  | 'quality_video_sequence'
  | 'soundtrack'
  | 'lyric_video';

export type StudioTemplateModelArtifact = {
  source: 'hub' | 'local';
  value: string;
  revision?: string;
  sha256?: string;
  byteSize?: number;
  license?: string;
  /** Optional reviewed policy reference. Runtime UI must resolve its copy from the policy registry. */
  usagePolicyId?: string;
};

export type StudioAudioFitSettings = {
  sourceStartSeconds: number;
  sourceDurationSeconds: number;
  targetDurationSeconds: number;
  delaySeconds?: number;
  targetSampleRate?: number;
  fadeInSeconds?: number;
  fadeOutSeconds?: number;
};

export type StudioTemplateLoraSettings = {
  model: StudioTemplateModelArtifact;
  baseModel?: StudioTemplateModelArtifact;
  weightName?: string;
  adapterName?: string;
  scale: number;
  schedulerClass?: string;
  schedulerConfig?: Record<string, boolean | number | string | null>;
  additionalAdapters?: StudioTemplateLoraSettings[];
};

export type StudioTemplateWorkflowBlockSettings = {
  retainedSoundMix?: { durationSeconds: number; sampleRate: number; levelDb: number; startSeconds: number };
  /** Fresh graph only: bounded JSON arrays wired to declared encoding inputs. */
  encodingInputs?: { role: StudioGraphRole; values: Record<string, number[]> };
  /** Fresh graph only: initial settings for a generator that declares prompt windows. */
  videoPromptWindows?: {
    promptsJson: string;
    segmentFrameLength: number;
    temporalOverlap: number;
    overlapConditionStrength: number;
  };
  videoMaskedComposite?: { maskGrowPixels: number; feather: number };
  maskedComposite?: {
    backgroundReferenceIndex: number;
    foregroundSize: { width: number; height: number };
    verticalPad: { width: number; height: number };
    horizontalPad: { width: number; height: number };
    crop: { x: number; y: number; width: number; height: number };
    maskChannel: 'luminance' | 'alpha' | 'red' | 'green' | 'blue';
    invertMask: boolean;
  };
  lora?: StudioTemplateLoraSettings;
  upscaler?: {
    model: StudioTemplateModelArtifact;
    downscale: number;
  };
  videoSequence?: {
    promptsJson: string;
    transitionSeconds: number;
    trimFrames?: number;
  };
  qualityVideoSequence?: {
    shotsJson: string;
    transitionSeconds: number;
    mode?: 'image_to_video' | 'text_to_video';
    fps?: number;
    width?: number;
    height?: number;
    steps?: number;
    guidanceScale?: number;
    secondaryGuidanceScale?: number;
    conditioningStrength?: number;
  };
  soundtrack?: {
    model: StudioTemplateModelArtifact;
    pipelineClass: 'AceStepPipeline' | 'StableAudioPipeline' | 'LongCatAudioDiTPipeline' | 'AudioLDM2Pipeline';
    prompt: string;
    negativePrompt?: string;
    durationSeconds: number;
    steps: number;
    guidanceScale: number;
    seed: number;
    bpm?: number;
    keyscale?: string;
    timesignature?: string;
    audioFit: StudioAudioFitSettings;
    soundLayer?: { levelDb: number; startSeconds: number };
  };
  lyricVideo?: {
    recipeVersion?: 'nine-scenes:v2';
    visualExecutionSelection?: StudioTemplateExecutionSelection;
    visualModel: StudioTemplateModelArtifact;
    promptsJson: string;
    lrc: string;
    transitionSeconds: number;
    fontSize?: number;
    bottomMargin?: number;
    audio: {
      prompt: string;
      lyrics: string;
      durationSeconds: number;
      steps: number;
      guidanceScale: number;
      shift?: number;
      seed: number;
      bpm?: number;
      keyscale?: string;
      timesignature?: string;
      vocalLanguage?: string;
    };
    audioFit: StudioAudioFitSettings;
  };
};

export type StudioTemplateMediaSlotKind =
  'image' | 'gif' | 'video' | 'audio' | 'json' | 'comparison_before' | 'comparison_after' | 'poster' | 'placeholder';

export type StudioTemplateMediaSlot = {
  id: string;
  label: string;
  kind: StudioTemplateMediaSlotKind;
  role?: 'preview' | 'before' | 'after' | 'poster' | 'hover' | 'comparison' | 'source' | 'output';
  path?: string;
  posterPath?: string;
  placeholder: string;
};

export type StudioTemplateReadinessPolicy =
  'runnable' | 'requires_input' | 'requires_model' | 'requires_backend' | 'planning';

export type StudioTemplateCategory =
  | 'concept'
  | 'product'
  | 'poster'
  | 'text'
  | 'edit'
  | 'control'
  | 'reference'
  | 'inpaint'
  | 'layers'
  | 'upscale'
  | 'outpaint'
  | 'low_vram'
  | 'lora'
  | 'video_generation'
  | 'video_edit'
  | 'video_inpaint'
  | 'video_outpaint'
  | 'video_control'
  | 'video_reference'
  | 'video_color'
  | 'audio_generation'
  | 'audio_edit'
  | 'flux';

export type StudioTemplateDifficulty = 'starter' | 'intermediate' | 'advanced' | 'blocked';

export type StudioTemplateThumbnailVariant =
  'image' | 'compareSlider' | 'hoverDissolve' | 'video' | 'audio' | 'contactSheet';

export type StudioTemplateInputRequirements = {
  referenceImages?: number;
  sourceImage?: boolean;
  maskImage?: boolean;
  controlImage?: boolean;
  sourceVideo?: boolean;
  maskVideo?: boolean;
  controlVideo?: boolean;
  sourceAudio?: boolean;
  referenceAudio?: boolean;
  loraAdapter?: boolean;
  upscalerModel?: boolean;
  sampleAssets?: string[];
};

export type StudioTemplateInputFormField =
  | 'referenceImages'
  | 'maskImage'
  | 'controlImage'
  | 'ipAdapterImage'
  | 'sourceVideo'
  | 'maskVideo'
  | 'controlVideo'
  | 'poseVideo'
  | 'faceVideo'
  | 'backgroundVideo'
  | 'sourceAudio'
  | 'referenceAudio';

export type StudioTemplateDefaultInputAsset = {
  id: string;
  label: string;
  mediaType: 'image' | 'video' | 'audio';
  /**
   * Browser-visible derivative used only to explain the input. It may be
   * transcoded independently and must never be sent to the graph as proof of
   * the reviewed runtime input.
   */
  previewPath?: string;
  /** Byte-identical runtime input fetched by the client and uploaded to MoDiff. */
  runtimePath: string;
  runtimeSha256: `sha256:bytes:${string}`;
  fileName?: string;
};

type StudioTemplateInputBindingBase = {
  id: string;
  label: string;
  mediaType: 'image' | 'video' | 'audio';
};

export type StudioTemplateInputBinding =
  | (StudioTemplateInputBindingBase & {
      origin: 'user';
      requiredAt: 'workflow_start';
      field: StudioTemplateInputFormField;
      count?: number;
    })
  | (StudioTemplateInputBindingBase & {
      origin: 'template';
      requiredAt: 'workflow_start';
      field: StudioTemplateInputFormField;
      defaultAssets: StudioTemplateDefaultInputAsset[];
    })
  | (StudioTemplateInputBindingBase & {
      origin: 'graph';
      requiredAt: 'downstream';
      producer: {
        role: StudioGraphRole;
        output: string;
      };
    });

export type StudioTemplateInputFormPatch = Partial<Pick<StudioFormState, StudioTemplateInputFormField>>;

export type StudioTemplateLockedSettings = Pick<
  StudioFormState,
  | 'mode'
  | 'modelType'
  | 'prompt'
  | 'negativePrompt'
  | 'width'
  | 'height'
  | 'seed'
  | 'randomSeed'
  | 'steps'
  | 'guidanceScale'
  | 'resourceMode'
  | 'dtype'
  | 'weightFormat'
  | 'quantizationMode'
  | 'autoOffload'
  | 'offloadMode'
  | 'strength'
  | 'layers'
  | 'outpaintLeft'
  | 'outpaintRight'
  | 'outpaintTop'
  | 'outpaintBottom'
  | 'outpaintOverlap'
  | 'outpaintFeather'
  | 'outpaintFillColor'
  | 'sourceVideo'
  | 'maskVideo'
  | 'controlVideo'
  | 'sourceAudio'
  | 'referenceAudio'
  | 'lyrics'
  | 'audioDuration'
  | 'extensionDuration'
  | 'vocalLanguage'
  | 'repaintingStart'
  | 'repaintingEnd'
  | 'audioCoverStrength'
  | 'shift'
  | 'bpm'
  | 'keyscale'
  | 'timesignature'
  | 'numFrames'
  | 'fps'
  | 'conditioningScale'
  | 'guidanceScale2'
  | 'outputType'
  | 'maxSequenceLength'
  | 'attentionKwargsJson'
>;

export type TemplateMotionReviewProfile = 'global_camera' | 'localized_subject';

export type TemplateExpectedOutput = {
  /** Complete source timing, SHA-bound to the published before/source input. */
  sourceTiming?: { schemaVersion: 1; sourceMediaHash: string; frames: number; fps: number };
  width?: number;
  height?: number;
  frames?: number;
  durationSeconds?: number;
  sampleRate?: number;
  motionReviewProfile?: TemplateMotionReviewProfile;
  minimumMotionCoverage?: number;
  minimumAdjacentMotionCoverage?: number;
  minimumEndToEndMotionCoverage?: number;
  /** Minimum share of half-second windows meeting the selected profile's active-motion threshold. */
  minimumActiveMotionWindowRatio?: number;
  /** Minimum share of half-second windows meeting the selected profile's strong-motion threshold. */
  minimumStrongMotionWindowRatio?: number;
  /** Maximum share of adjacent frame pairs below the selected profile's low-motion threshold. */
  maximumLowMotionFrameRatio?: number;
  /** Maximum near-black pixel share permitted in any single decoded frame. */
  maximumNearBlackFrameRatio?: number;
  /** Require a non-silent embedded audio stream in the delivered video. */
  requiresAudio?: boolean;
};

export type StudioTemplateExample = {
  mediaType: TemplateMediaType;
  status: TemplateExactnessStatus;
  lockedSeed: number;
  // Retained catalog records may preserve PAG form values alongside their
  // verified executable settings. Their recipes use the model's PAG defaults.
  lockedSettings?: Partial<
    StudioTemplateLockedSettings &
      Pick<StudioFormState, 'device' | 'speechLanguage' | 'pagScale' | 'pagAdaptiveScale' | 'attentionBackend'>
  > & {
    // The source-bound retained recipes record the shared input resolution default.
    matchInputResolution?: true;
  };
  /** Contract for each primary runtime output emitted by the graph. */
  expectedOutput?: TemplateExpectedOutput;
  /** Optional derived gallery-media override, such as a review contact sheet. */
  galleryExpectedOutput?: TemplateExpectedOutput;
  /** The specific native video accepted for a retained technical preview. */
  retainedVideoPreview?: import('./retainedVideoPreview').RetainedVideoPreview;
  modelRevision: string;
  runtimeEstimate: string;
  outputPath?: string;
  thumbnailPath?: string;
  mediaHash?: string;
  runtimeFingerprint?: string;
  verificationTimestamp?: string;
  blockReason?: string;
  notes?: string;
};

export type StudioTemplatePromptGuide = {
  subject: string[];
  composition: string[];
  style: string[];
  lighting: string[];
  camera: string[];
  textRendering: string[];
  negative: string[];
  modelHints: string[];
  environment?: string[];
  materials?: string[];
  preservation?: string[];
  change?: string[];
  motion?: string[];
  continuity?: string[];
  arrangement?: string[];
  mix?: string[];
  parameters?: string[];
};

export type StudioTemplatePredictability = {
  lockReason: string;
  exactnessNotes: string[];
  deterministicSettings: Partial<StudioTemplateLockedSettings>;
  requiredModels?: StudioModelRequirement[];
};

export type StudioTemplateExecutionSelection = {
  schemaVersion: 1;
  pipelineClass: string;
  task: string;
  executionProfileId: string;
  /** Existing backend recipe supplies semantic field/utility bindings only. */
  bindingSpec: { modelType: StudioModelType; mode: StudioMode };
  implementation: 'native_stages' | 'pipeline_stages' | 'whole_pipeline';
  /** Fresh authoring only: an empty initial text input retains its resolved
   * backend default. Authored text and subsequent edits always take priority. */
  backendDefaultInputs?: Array<'prompt' | 'negativePrompt'>;
  /** Explicit initial recipe policy; Auto and Gallery qualification stay separate. */
  memoryPolicy?: 'custom_experimental';
  /** Exact backend declaration for fresh graph bindings and initial controls. */
  authoringRecipeId?: string;
  /** Original whole-pipeline default identity for a single native descriptor. */
  loraPolicy?: { defaultAdapterName: string };
  note?: string;
};

export type StudioTemplate = {
  id: StudioTemplateId;
  label: string;
  mode: StudioMode;
  modelType: StudioModelType;
  /** Exact recipe artifact name when one backend class serves several model variants. */
  modelDisplayName?: string;
  intentGroup?: StudioTemplateIntentGroup;
  category?: StudioTemplateCategory;
  tags?: string[];
  difficulty?: StudioTemplateDifficulty;
  thumbnailVariant?: StudioTemplateThumbnailVariant;
  inputRequirements?: StudioTemplateInputRequirements;
  inputBindings?: StudioTemplateInputBinding[];
  outputKinds?: TemplateMediaType[];
  mediaSlots?: StudioTemplateMediaSlot[];
  requiredBackendCapabilities?: string[];
  workflowBlocks?: StudioTemplateWorkflowBlock[];
  workflowBlockSettings?: StudioTemplateWorkflowBlockSettings;
  /** Exact fresh-workflow choice; never applied to an existing saved graph. */
  executionSelection?: StudioTemplateExecutionSelection;
  /** Declared immutable artifact for this fresh recipe's backend model owner. */
  modelArtifact?: StudioTemplateModelArtifact;
  videoDelivery?: 'native' | 'spatial_upscale';
  /**
   * `user_supplied` marks a runnable bring-your-own-model recipe whose card
   * must be complete, but which cannot honestly ship a generated proof for an
   * adapter that only exists on the user's machine.
   */
  evidencePolicy?: 'generated' | 'user_supplied';
  /** Exact loader contract key used by serial qualification runs to retain one compatible pipeline safely. */
  runtimeReuseKey?: string;
  readinessPolicy?: StudioTemplateReadinessPolicy;
  vramEstimate?: string;
  runtimeEstimate?: string;
  userGoal?: string;
  recipeSummary?: string;
  verificationStatus?: TemplateExactnessStatus;
  description: string;
  /**
   * `adapter_reference` preserves a deliberately minimal, adapter-qualified
   * prompt instead of expanding it with generic production language that can
   * dilute the adapter's documented conditioning.
   */
  promptQualityPolicy?: 'modality_complete' | 'adapter_reference' | 'raw_layout_reference';
  prompt: string;
  negativePrompt?: string;
  presetId?: StudioPresetId;
  example?: StudioTemplateExample;
  promptGuide?: StudioTemplatePromptGuide;
  predictability?: StudioTemplatePredictability;
};

export type StudioGraphSnapshot = {
  nodes: unknown[];
  edges: unknown[];
  viewport?: unknown;
};

export type StudioRunIdentity = {
  runId: string;
  sid?: string | null;
  taskId?: string | null;
  response?: unknown;
};

export type StudioRunContext = {
  id: string;
  startedAt: number;
  completedAt?: number;
  status?: 'submitted' | 'running' | 'completed' | 'failed' | 'cancelled';
  clientRunId: string;
  runInputHash: string;
  workflowTabId?: string | null;
  canvasEpoch?: number;
  form: StudioFormState;
  graph: StudioGraphSnapshot;
  binding: StudioGraphBinding | null;
  apiGraph?: unknown;
  run?: StudioRunIdentity;
  templateId?: StudioTemplateId;
  sourceOutputId?: string;
  variationGroupId?: string;
  variationLabel?: string;
};

export type StudioEncodedVideoMetadata = {
  source: 'encoded-file';
  width?: number;
  height?: number;
  frame_count?: number;
  fps?: number;
  duration_seconds?: number;
};

export type StudioOutputMediaItem = {
  index: number;
  mediaMetadata?: StudioEncodedVideoMetadata;
  role?: string;
  label?: string;
  value?: unknown;
  url: string;
  displayType?: 'image' | 'video' | 'audio' | 'text' | 'json' | 'unknown';
  backendPath?: string;
  mediaHash?: string;
  contentType?: string;
  byteSize?: number;
  width?: number;
  height?: number;
  durationSeconds?: number;
  clientRunId?: string;
  runInputHash?: string;
  attemptIndex?: number;
  taskId?: string | null;
};

export type StudioImportedAsset = {
  id: string;
  kind: 'imported';
  name: string;
  url: string;
  backendPath?: string;
  displayType: 'image' | 'video' | 'audio' | 'unknown';
  mimeType?: string;
  byteSize?: number;
  createdAt: number;
  source: 'upload';
  storage?: 'backend' | 'browser';
};

export type StudioOutputProvenance = {
  schemaVersion: 1;
  source: 'frontend-record' | 'backend-record' | 'template-gallery';
  capturedAt: string;
  templateId?: StudioTemplateId;
  templateLockHash?: string;
  promptSettingsHash?: string;
  exactTemplateCompatible?: boolean;
  backendExecutionId?: string | null;
  clientRunId?: string;
  runInputHash?: string;
  workflowTabId?: string | null;
  attemptIndex?: number;
  nodeId: string;
  graphBindingFingerprint?: string;
  modelRevision?: string;
  runtimeFingerprint?: string;
  resourcePlan?: Record<string, unknown>;
  mediaHash?: string;
  mediaCollectionHash?: string;
  mediaItems?: StudioOutputMediaItem[];
  video?: {
    sourceVideo?: string;
    maskVideo?: string;
    controlVideo?: string;
    numFrames?: number;
    fps?: number;
    conditioningScale?: number;
    guidanceScale2?: number;
    outputType?: StudioFormState['outputType'];
  };
  audio?: {
    sourceAudio?: string;
    referenceAudio?: string;
    durationSeconds?: number;
  };
};

export type LegacyStudioOutputField =
  'mode' | 'modelType' | 'seed' | 'width' | 'height' | 'steps' | 'guidanceScale' | 'numFrames' | 'fps';

export type StudioOutput = {
  /** Presence in receipt-free historical metadata; never backend execution evidence. */
  legacyRecordedFields?: LegacyStudioOutputField[];
  resolvedExecutionInputs?: import('./resolvedExecutionInputs').ResolvedExecutionInputs;
  id: string;
  clientRunId?: string;
  runInputHash?: string;
  workflowTabId?: string | null;
  attemptIndex?: number;
  nodeId: string;
  fieldKey: string;
  value: unknown;
  url: string;
  mode: StudioMode;
  modelType: StudioModelType;
  modelLabel: string;
  repo: string;
  templateId?: StudioTemplateId;
  templateLabel?: string;
  runId?: string;
  taskId?: string | null;
  sid?: string | null;
  prompt: string;
  negativePrompt: string;
  seed: number;
  width: number;
  height: number;
  steps: number;
  guidanceScale: number;
  referenceImages: string[];
  sourceOutputId?: string;
  formSnapshot: StudioFormState;
  graphSnapshot?: StudioGraphSnapshot;
  graphBindingSnapshot?: StudioGraphBinding | null;
  apiGraphSnapshot?: unknown;
  createdAt: number;
  favorite: boolean;
  parentId?: string;
  backendImagePath?: string;
  backendMediaPath?: string;
  backendSyncedAt?: number;
  displayType?: 'image' | 'image_collection' | 'video' | 'audio' | 'text' | 'json' | 'unknown';
  mediaHash?: string;
  mediaCollectionHash?: string;
  mediaItems?: StudioOutputMediaItem[];
  templateLockHash?: string;
  promptSettingsHash?: string;
  exactTemplateCompatible?: boolean;
  variationGroupId?: string;
  variationLabel?: string;
  provenance?: StudioOutputProvenance;
  backendProvenance?: {
    schemaVersion: 1;
    source: 'backend-record';
    capturedAt: number;
    backendExecutionId?: string | null;
    clientRunId?: string;
    runInputHash?: string;
    workflowTabId?: string | null;
    attemptIndex?: number;
    nodeId?: string;
    fieldKey?: string;
    historyPath?: string;
    mediaPath?: string;
    mediaHash?: string;
    mediaCollectionHash?: string;
    mediaItems?: StudioOutputMediaItem[];
    runtimeFingerprint?: string;
    templateId?: StudioTemplateId;
    templateLockHash?: string;
    promptSettingsHash?: string;
  };
};

export type StudioPreviewSlotStatus =
  'empty' | 'pending' | 'ready' | 'failed' | 'cancelled' | 'completed_without_output';

export type StudioPreviewSlot = {
  schemaVersion: 1;
  workflowTabId: string;
  nodeId: string;
  fieldKey: string;
  currentOutputId: string | null;
  pendingClientRunId: string | null;
  pendingTaskId: string | null;
  generation: number;
  attemptIndex: number | null;
  status: StudioPreviewSlotStatus;
  updatedAt: number;
};
