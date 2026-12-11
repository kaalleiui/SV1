import { LightPresetKey, SceneBeat, WordTiming } from './penicillinData';
import { AppPreferences, DirectorOverrides } from './directorStore';
import { ScientistExpression, ScientistPose } from '../three/toonCast';

export type StageThemeId =
  | 'penicillin_lab'
  | 'science_lab'
  | 'cozy_desk'
  | 'city_street'
  | 'ocean_deck'
  | 'gym'
  | 'gym_studio'
  | 'school_nilai_nol'
  | 'marathon_421'
  | 'superpower_time_4380'
  | 'bank_robbery_queue'
  | 'boxing_time_freeze'
  | 'dentist_clinic_scared'
  | 'minimal_stage';

export type PropAssetId =
  | 'microscope'
  | 'petri_dish'
  | 'dish_stack'
  | 'penicillin_vial'
  | 'laptop'
  | 'coffee_mug'
  | 'chalkboard'
  | 'spyglass'
  | 'ship_wheel'
  | 'streetlamp'
  | 'holo_cube'
  | 'dumbbell_rack'
  | 'treadmill'
  | 'punching_bag'
  | 'gym_mat'
  | 'weight_bench'
  | 'kettlebell_weights'
  | 'elliptical'
  | 'lat_pulldown'
  | 'pec_deck'
  | 'barbell_stand'
  | 'large_wall_mirror'
  | 'glass_door'
  | 'phone_tripod'
  | 'yoga_mat_flat'
  | 'gym_bag_bottle'
  | 'studio_bench'
  | 'cctv_camera'
  | 'long_gym_mat'
  | 'rolled_gym_mat'
  | 'city_fountain'
  | 'prank_camera_rig'
  | 'prank_tv_screen'
  | 'city_bench_planter'
  | 'shock_control_box'
  | 'arcane_grimoire'
  | 'magic_wand'
  | 'magic_rune_circle'
  | 'elemental_crystal_orb'
  | 'magic_fire_orb'
  | 'magic_water_orb'
  | 'magic_wind_vortex'
  | 'magic_earth_spire'
  | 'magic_lightning_arc';

export type CameraPresetId =
  | 'dutch_sweep'
  | 'orbital_glide'
  | 'dolly_zoom'
  | 'crane_rise'
  | 'pendulum_arc'
  | 'reaction_closeup'
  | 'hero_low_angle'
  | 'jump_punch_in'
  | 'whip_pan_fast'
  | 'tight_over_shoulder'
  | 'top_down_insert';

export type HeadgearStyle =
  | 'none'
  | 'boater'
  | 'detective'
  | 'bandana'
  | 'chef'
  | 'visor'
  | 'cap'
  | 'headband'
  | 'heart_headband';

export type HeldPropId =
  | 'none'
  | 'magnifier'
  | 'suitcase'
  | 'mug'
  | 'penicillin'
  | 'laptop'
  | 'spyglass'
  | 'microphone'
  | 'flashlight'
  | 'dumbbell'
  | 'barbell'
  | 'smartphone'
  | 'rolled_mat'
  | 'dead_smartphone'
  | 'black_cutting_board'
  | 'white_bread_slice'
  | 'broken_calculator'
  | 'soda_bottle_2l'
  | 'clipboard'
  | 'water_tumbler'
  | 'water_bottle'
  | 'protein_tumbler_p'
  | 'heavy_barbell'
  | 'mega_barbell'
  | 'magic_wand'
  | 'grimoire'
  | 'grimoire_and_wand';

export type ModularLightMood =
  | 'morning_day'
  | 'golden_hour'
  | 'cool_mystery'
  | 'cyber_glow'
  | 'sunset_drama'
  | 'spotlight_hero';

export type VoiceName = 'Puck' | 'Charon' | 'Kore' | 'Fenrir' | 'Zephyr';

export type BgmPresetId =
  | 'none'
  | 'bgm_dark_tension'
  | 'bgm_creepy_stalker'
  | 'bgm_epic_drama'
  | 'bgm_gym_hype'
  | 'bgm_warm_story';

export type SfxPresetId =
  | 'none'
  | 'sfx_boom_hit'
  | 'sfx_riser_tension'
  | 'sfx_heartbeat_thump'
  | 'sfx_sting_violin'
  | 'sfx_camera_shutter'
  | 'sfx_footsteps_tense'
  | 'sfx_whoosh_dark'
  | 'sfx_gasp_chime'
  | 'sfx_electric_zap';

export interface CharacterAppearance {
  id: string;
  name: string;
  skinColor: string;
  hairColor: string;
  coatColor: string;
  coatShadeColor: string;
  vestColor: string;
  tieColor: string;
  headgear: HeadgearStyle;
  hatColor: string;
  hatBandColor: string;
  glasses: boolean;
  mustache: boolean;
  outfitStyle?:
    | 'coat'
    | 'gym_crop'
    | 'gym_tank'
    | 'hoodie'
    | 'casual_jacket'
    | 'mayor_suit'
    | 'superpower_time'
    | 'lilac_tee_skirt';
  hairStyle?: 'short' | 'ponytail' | 'bald' | 'spiky_blonde' | 'high_ponytail_scrunchie';
  footwearStyle?: 'classic' | 'sneaker' | 'pointed_yellow' | 'sleek_black';
  neckCollar?: 'none' | 'intact' | 'broken';
  whistle?: boolean;
}

export interface StagePalette {
  wall: string;
  floor: string;
  accent: string;
  skyTop: string;
  skyHorizon: string;
}

export interface SecondaryActorCue {
  characterPresetId: string;
  startPos: [number, number, number];
  endPos: [number, number, number];
  moveStartAt?: number;
  moveEndAt?: number;
  pose: ScientistPose;
  endPose?: ScientistPose;
  poseSwitchAt?: number;
  expression: ScientistExpression;
  heldProp?: HeldPropId;
  facingYaw: number;
  endFacingYaw?: number;
  scale?: number;
}

export interface StudioSceneBeat extends SceneBeat {
  emphasisWords?: string[];
  cameraPreset?: CameraPresetId;
  lightMood?: ModularLightMood;
  expression?: ScientistExpression;
  pose?: ScientistPose;
  heldProp?: HeldPropId;
  facingYaw?: number;
  primaryEndYaw?: number;
  showHat?: boolean;
  primaryPos?: [number, number, number];
  primaryStartPos?: [number, number, number];
  primaryEndPos?: [number, number, number];
  primaryVisible?: boolean;
  secondaryActor?: SecondaryActorCue;
  cameraTarget?:
    | 'primary'
    | 'secondary'
    | 'bg_lifter'
    | 'bg_runner'
    | 'bg_row'
    | 'bg_fountain'
    | 'bg_bread'
    | 'bg_mayor'
    | 'bg_shock'
    | 'bg_lookup'
    | 'bg_stare_face'
    | 'bg_powerbox'
    | 'bg_chat_a'
    | 'bg_chat_b'
    | 'space_earth'
    | 'cctv_bima'
    | 'side_tracking'
    | 'bg_tv'
    | 'living_room_tv'
    | 'ep3_press_low'
    | 'ep3_wide_squat'
    | 'ep3_ecu_bicep'
    | 'ep3_profile_pant'
    | 'ep3_final_rep'
    | 'ep3_trainer_cu'
    | 'ep3_trainer_pov'
    | 'ep3_pushup_crane'
    | 'ep3_bubble_supp'
    | 'ep3_bubble_diet'
    | 'ep3_bubble_super'
    | 'ep3_bench_track'
    | 'ep3_ots_clipboard'
    | 'ep3_bubble_water'
    | 'ep3_bubble_shaker'
    | 'ep3_whip_pivot'
    | 'ep3_trainer_jaw'
    | 'ep3_soda_caught'
    | 'ep3_soda_orbit'
    | 'ep3_soda_2l'
    | 'ep3_panic_trainer'
    | 'ep3_bubble_stomach'
    | 'ep3_bubble_sugar'
    | 'ep3_bottle_floor'
    | 'ep3_refreshed'
    | 'ep3_finale';
  bgExtrasPose?: ScientistPose;
  bgExtrasExpression?: ScientistExpression;
  beatEffect?:
    | 'lightning'
    | 'shock'
    | 'prank_live'
    | 'sweat_wet'
    | 'aura_gold'
    | 'aura_orange'
    | 'red_spotlight'
    | 'alarm_panic'
    | 'shockwave_finale'
    | 'cold_pivot'
    | 'shatter_bubble';
  sfxId?: SfxPresetId;
  impactSfxId?: SfxPresetId;
}

export type AudioSourceSpec =
  | { kind: 'url'; url: string }
  | { kind: 'blob'; blob: Blob };

export interface ShortProject {
  id: string;
  title: string;
  topic: string;
  folder?: string;
  language: string;
  createdAt: string;
  updatedAt: string;
  isBuiltIn?: boolean;
  templateVersion?: number;
  noOnScreenText?: boolean;
  thumbnailDataUrl?: string;
  stageTheme: StageThemeId;
  palette: StagePalette;
  signTitle: string;
  signSubtitle: string;
  propIds: PropAssetId[];
  character: CharacterAppearance;
  voiceName: VoiceName;
  voiceStyle?: string;
  rigVersion?: 'v1' | 'v2';
  bgmTrackId?: BgmPresetId;
  bgmVolume?: number;
  sfxVolume?: number;
  durationSec: number;
  audioSource: AudioSourceSpec;
  scenes: StudioSceneBeat[];
  wordTimings: WordTiming[];
  directorOverrides: DirectorOverrides;
  appPreferences: AppPreferences;
}

export type AssetCategory = 'stages' | 'props' | 'characters' | 'animations' | 'cameras' | 'audio';

export interface AssetCatalogEntry {
  id: string;
  category: AssetCategory;
  name: string;
  subtitle: string;
  description: string;
  meta: string;
  stageThemeId?: StageThemeId;
  propId?: PropAssetId;
  characterPreset?: CharacterAppearance;
  cameraPresetId?: CameraPresetId;
  animationSet?: {
    characterPresetId: string;
    pose: ScientistPose;
    expression: ScientistExpression;
    heldProp: HeldPropId;
  };
  audioAsset?: {
    kind: 'bgm' | 'sfx';
    bgmId?: BgmPresetId;
    sfxId?: SfxPresetId;
    bpm?: number;
    mood: string;
    durationPreviewSec: number;
  };
  formula?: string;
}

export function mapLightMoodToPresetKey(mood?: ModularLightMood): LightPresetKey {
  switch (mood) {
    case 'golden_hour':
      return 'vacation_golden';
    case 'cool_mystery':
      return 'sep3_cool';
    case 'cyber_glow':
      return 'macro_dish';
    case 'sunset_drama':
      return 'thermal_split';
    case 'spotlight_hero':
      return 'hero_penicillin';
    case 'morning_day':
    default:
      return 'london_day';
  }
}
