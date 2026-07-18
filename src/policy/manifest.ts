import type { PolicyEntry } from "./types.ts";

const SCENE = "editor_toolset.toolsets.scene.SceneTools";
const ACTOR = "editor_toolset.toolsets.actor.ActorTools";
const ASSET = "editor_toolset.toolsets.asset.AssetTools";
const OBJECT = "editor_toolset.toolsets.object.ObjectTools";
const STATIC_MESH = "editor_toolset.toolsets.static_mesh.StaticMeshTools";
const SKELETAL_MESH = "editor_toolset.toolsets.skeletal_mesh.SkeletalMeshTools";
const PROGRAMMATIC = "editor_toolset.toolsets.programmatic.ProgrammaticToolset";

const entries = (
  toolset: string,
  risk: PolicyEntry["risk"],
  names: string[],
  description: string,
): PolicyEntry[] => names.map((tool) => ({ toolset, tool, risk, description }));

/**
 * Exact UE 5.8 baseline. Unknown entries always fail closed. The catalog audit in
 * `doctor` is the supported path for identifying policy drift.
 */
export const UE_5_8_POLICY: readonly PolicyEntry[] = Object.freeze([
  ...entries(SCENE, "ephemeral", ["load_level", "edit_level_instance"], "Changes editor state without directly persisting content"),
  ...entries(SCENE, "read", [
    "get_current_level",
    "get_collision_channels",
    "find_actors",
    "get_folders",
    "get_actors_in_folder",
    "trace_world",
    "can_edit",
    "is_checked_out",
  ], "Inspects the current scene"),
  ...entries(SCENE, "mutate", [
    "add_to_scene_from_class",
    "add_to_scene_from_asset",
    "set_actor_folder",
    "rename_folder",
    "create_level_instance",
    "commit_level_instance",
    "save_actor",
  ], "Changes level content"),
  ...entries(SCENE, "destructive", ["remove_from_scene", "delete_folder", "merge_actors"], "Removes or replaces level content"),
  ...entries(ACTOR, "read", [
    "get_name",
    "get_label",
    "get_class",
    "get_transform",
    "get_bounds",
    "get_tags",
    "get_parent",
    "get_children",
    "get_components",
  ], "Inspects an actor"),
  ...entries(ACTOR, "mutate", [
    "set_label",
    "set_transform",
    "set_tags",
    "set_parent",
    "add_component",
  ], "Changes actor content"),
  ...entries(ACTOR, "destructive", ["remove_component"], "Removes actor content"),
  ...entries(ASSET, "read", [
    "exists",
    "find",
    "list",
    "get_class",
    "get_metadata",
    "is_dirty",
    "can_edit",
  ], "Inspects Unreal assets"),
  ...entries(ASSET, "mutate", ["duplicate", "rename", "set_metadata", "save"], "Changes or saves Unreal assets"),
  ...entries(ASSET, "destructive", ["delete"], "Deletes Unreal assets"),
  ...entries(OBJECT, "read", ["get_class", "get_name", "get_path", "get_properties", "get_property"], "Inspects an Unreal object"),
  ...entries(OBJECT, "mutate", ["set_property", "set_properties"], "Changes an Unreal object"),
  ...entries(STATIC_MESH, "read", [
    "get_lod_count",
    "get_triangle_count",
    "get_vertex_count",
    "get_bounds",
    "get_material_slots",
    "get_material",
    "get_lod_thresholds",
    "is_nanite_enabled",
  ], "Inspects a static mesh"),
  ...entries(STATIC_MESH, "mutate", [
    "set_material",
    "set_lod_thresholds",
    "generate_lods",
    "generate_convex_collisions",
    "set_nanite_enabled",
  ], "Changes a static mesh"),
  ...entries(STATIC_MESH, "destructive", ["remove_lods", "remove_collisions"], "Removes static mesh data"),
  ...entries(SKELETAL_MESH, "read", [
    "get_lod_count",
    "get_vertex_count",
    "get_section_count",
    "get_bounds",
    "get_skeleton",
    "get_bone_names",
    "get_bone_parent",
    "get_bone_children",
    "get_material_slots",
    "get_material",
    "get_physics_asset",
    "get_morph_target_names",
    "get_socket_names",
    "get_socket_bone",
    "get_socket_transform",
  ], "Inspects a skeletal mesh"),
  ...entries(SKELETAL_MESH, "mutate", [
    "set_material",
    "assign_physics_asset",
    "add_socket",
    "set_socket_transform",
    "rename_socket",
  ], "Changes a skeletal mesh"),
  ...entries(SKELETAL_MESH, "destructive", ["remove_socket"], "Removes skeletal mesh data"),
  ...entries(PROGRAMMATIC, "raw_python", ["execute_tool_script"], "Runs Epic's sandboxed programmatic tool script"),
]);

export const POLICY_TOOLSETS = Object.freeze({ SCENE, ACTOR, ASSET, OBJECT, STATIC_MESH, SKELETAL_MESH, PROGRAMMATIC });

