import type { PolicyEntry } from "./types.ts";

const SCENE = "editor_toolset.toolsets.scene.SceneTools";
const ACTOR = "editor_toolset.toolsets.actor.ActorTools";
const ASSET = "editor_toolset.toolsets.asset.AssetTools";
const OBJECT = "editor_toolset.toolsets.object.ObjectTools";
const BLUEPRINT = "editor_toolset.toolsets.blueprint.BlueprintTools";
const PRIMITIVE = "editor_toolset.toolsets.primitive.PrimitiveTools";
const STATIC_MESH = "editor_toolset.toolsets.static_mesh.StaticMeshTools";
const SKELETAL_MESH = "editor_toolset.toolsets.skeletal_mesh.SkeletalMeshTools";
const TEXTURE = "editor_toolset.toolsets.texture.TextureTools";
const MATERIAL = "editor_toolset.toolsets.material.MaterialTools";
const MATERIAL_INSTANCE = "editor_toolset.toolsets.material_instance.MaterialInstanceTools";
const DATA_ASSET = "editor_toolset.toolsets.data_asset.DataAssetTools";
const DATA_TABLE = "editor_toolset.toolsets.data_table.DataTableTools";
const CURVE_TABLE = "editor_toolset.toolsets.curve_table.CurveTableTools";
const STRING_TABLE = "editor_toolset.toolsets.string_table.StringTableTools";
const PROGRAMMATIC = "editor_toolset.toolsets.programmatic.ProgrammaticToolset";
const PCG = "PCGToolset.PCGToolset";
const PCG_SPATIAL = "PCGToolset.PCGSpatialToolset";
const UMG = "UMGToolSet.UMGToolSet";
const MVVM = "MVVMToolset.MVVMToolset";
const AUTOMATION = "AutomationTestToolset.AutomationTestToolset";
const SLATE = "SlateInspectorToolset.SlateInspectorToolset";

const entries = (
  toolset: string,
  risk: PolicyEntry["risk"],
  names: string[],
  description: string,
): PolicyEntry[] => names.map((tool) => ({ toolset, tool, risk, description }));

/**
 * Exact UE 5.8 baseline compiled from Epic's registered Python and C++
 * ToolsetDefinitions. Unknown entries always fail closed. Intentionally absent
 * tools include AssetTools.read_file/write_file and Slate UI interaction calls,
 * because either would bypass the harness's smaller capability boundary.
 */
export const UE_5_8_POLICY: readonly PolicyEntry[] = Object.freeze([
  ...entries(SCENE, "ephemeral", ["load_level", "edit_level_instance"], "Changes the active editor state without directly saving content"),
  ...entries(SCENE, "read", [
    "get_current_level", "get_collision_channels", "find_actors", "get_folders", "get_actors_in_folder",
    "trace_world", "can_edit", "is_checked_out",
  ], "Inspects the current scene"),
  ...entries(SCENE, "mutate", [
    "add_to_scene_from_class", "add_to_scene_from_asset", "set_actor_folder", "rename_folder",
    "create_level_instance", "commit_level_instance", "save_actor",
  ], "Changes level content"),
  ...entries(SCENE, "destructive", ["remove_from_scene", "delete_folder", "merge_actors"], "Removes or replaces level content"),

  ...entries(ACTOR, "read", [
    "get_label", "get_tags", "has_tag", "get_actor_transform", "get_root_component", "get_component_actor",
    "get_parent_component", "get_actor_bounds", "get_components",
  ], "Inspects an actor or component"),
  ...entries(ACTOR, "mutate", [
    "set_label", "add_tag", "remove_tag", "set_actor_transform", "look_at", "set_parent_component", "add_component",
  ], "Changes actor or component content"),
  ...entries(ACTOR, "destructive", ["remove_component"], "Removes actor component content"),

  ...entries(ASSET, "read", [
    "list_folders", "exists", "find_assets", "get_asset_tags", "get_asset_class", "get_metadata_tags", "load_asset",
    "is_dirty", "can_edit_asset", "is_checked_out", "get_referencers", "get_dependencies", "get_plugin_content_paths",
  ], "Inspects Unreal assets and content folders"),
  ...entries(ASSET, "mutate", ["create_folder", "duplicate", "move", "update_metadata_tags", "save_assets"], "Changes or saves Unreal assets"),
  ...entries(ASSET, "destructive", ["delete"], "Deletes an Unreal asset or content folder"),

  ...entries(OBJECT, "read", ["search_subclasses", "get_class", "list_properties", "get_properties"], "Inspects an Unreal object"),
  ...entries(OBJECT, "mutate", ["set_properties", "reset_properties"], "Changes Unreal object properties"),

  ...entries(BLUEPRINT, "read", [
    "get_default_object", "list_graphs", "get_graph", "list_functions", "list_events", "get_node_infos",
    "get_create_event_function", "list_compatible_event_functions", "find_nodes", "get_connected_subgraph",
    "find_node_types", "get_node_type_pins", "find_node_categories", "list_component_events", "get_pin_value",
    "get_parent", "list_variables", "get_variable_replication", "get_variable_category", "list_event_dispatchers",
    "get_graph_dsl_docs", "read_graph_dsl",
  ], "Inspects Blueprint structure"),
  ...entries(BLUEPRINT, "mutate", [
    "create", "compile_blueprint", "add_function_graph", "add_event", "add_function_param", "add_struct_function_param",
    "add_object_function_param", "set_create_event_function", "add_component_bound_event", "create_node", "add_node_pin",
    "retarget_node_class", "set_node_position", "arrange_nodes", "connect_pins", "set_pin_value", "set_parent",
    "add_variable", "add_struct_variable", "add_object_variable", "set_variable_instance_editable",
    "set_variable_replication", "set_variable_category", "add_event_dispatcher", "write_graph_dsl",
  ], "Changes Blueprint content"),
  ...entries(BLUEPRINT, "destructive", [
    "remove_function_graph", "remove_function_param", "delete_node", "remove_node_pin", "break_pins", "remove_variable",
  ], "Removes Blueprint structure"),

  ...entries(PRIMITIVE, "mutate", ["add_cube", "add_sphere", "add_cylinder", "add_cone"], "Adds primitive components to actor content"),
  ...entries(STATIC_MESH, "read", [
    "get_lod_count", "get_triangle_count", "get_vertex_count", "get_bounds", "get_material_slots", "get_material",
    "get_lod_thresholds", "is_nanite_enabled",
  ], "Inspects a static mesh"),
  ...entries(STATIC_MESH, "mutate", [
    "import_file", "set_material", "set_lod_thresholds", "generate_lods", "generate_convex_collisions", "set_nanite_enabled",
  ], "Imports or changes a static mesh"),
  ...entries(STATIC_MESH, "destructive", ["remove_lods", "remove_collisions"], "Removes static mesh data"),
  ...entries(SKELETAL_MESH, "read", [
    "get_lod_count", "get_vertex_count", "get_section_count", "get_bounds", "get_skeleton", "get_bone_names",
    "get_bone_parent", "get_bone_children", "get_material_slots", "get_material", "get_physics_asset",
    "get_morph_target_names", "get_socket_names", "get_socket_bone", "get_socket_transform",
  ], "Inspects a skeletal mesh"),
  ...entries(SKELETAL_MESH, "mutate", [
    "import_file", "set_material", "assign_physics_asset", "add_socket", "set_socket_transform", "rename_socket",
  ], "Imports or changes a skeletal mesh"),
  ...entries(SKELETAL_MESH, "destructive", ["remove_socket"], "Removes skeletal mesh data"),
  ...entries(TEXTURE, "read", ["get_size"], "Inspects a texture"),
  ...entries(TEXTURE, "mutate", ["import_file"], "Imports a texture asset"),

  ...entries(MATERIAL, "read", [
    "list_expression_classes", "get_expressions", "list_parameter_groups", "get_expression_input_names",
    "get_expression_output_names", "get_expression_inputs", "get_property_input", "get_referencing_materials",
  ], "Inspects material graphs"),
  ...entries(MATERIAL, "mutate", [
    "create_material", "create_function", "create_parameter_collection", "add_expression", "layout_expressions",
    "rename_parameter_group", "connect_expressions", "disconnect_expressions", "connect_to_output",
    "disconnect_from_output", "recompile",
  ], "Changes material graphs"),
  ...entries(MATERIAL, "destructive", ["delete_expression", "delete_parameter_group", "delete_unused_expressions"], "Removes material graph content"),
  ...entries(MATERIAL_INSTANCE, "read", [
    "list_parameters", "get_scalar_parameter", "get_vector_parameter", "get_texture_parameter", "get_static_switch_parameter",
  ], "Inspects material parameters"),
  ...entries(MATERIAL_INSTANCE, "mutate", [
    "create", "set_scalar_parameter", "set_vector_parameter", "set_texture_parameter", "set_static_switch_parameter",
    "set_parent", "set_parameter_override",
  ], "Changes material instance parameters"),
  ...entries(MATERIAL_INSTANCE, "destructive", ["clear_parameters"], "Clears material instance overrides"),

  ...entries(DATA_ASSET, "mutate", ["create"], "Creates a data asset"),
  ...entries(DATA_TABLE, "read", ["search_row_structs", "get_schema", "list_rows", "get_rows"], "Inspects a data table"),
  ...entries(DATA_TABLE, "mutate", ["import_file", "create", "add_rows", "rename_rows", "set_rows"], "Changes a data table"),
  ...entries(DATA_TABLE, "destructive", ["remove_rows"], "Removes data table rows"),
  ...entries(CURVE_TABLE, "read", ["list_rows", "get_keys"], "Inspects a curve table"),
  ...entries(CURVE_TABLE, "mutate", ["import_file", "create", "add_row", "rename_row", "add_key", "set_keys"], "Changes a curve table"),
  ...entries(CURVE_TABLE, "destructive", ["remove_row"], "Removes a curve table row"),
  ...entries(STRING_TABLE, "read", ["get_table_id", "get_namespace", "list_keys", "get_entry"], "Inspects a string table"),
  ...entries(STRING_TABLE, "mutate", ["import_file", "create", "set_entry"], "Changes a string table"),
  ...entries(STRING_TABLE, "destructive", ["remove_entry"], "Removes a string table entry"),

  ...entries(PCG, "read", [
    "GetGraphStructure", "GetGraphSchema", "GetGraphDescription", "ListGraphInstances", "GetGraphInstanceParams",
    "ListNativeNodes", "ListAvailableSubgraphs", "GetNativeNodeSchema", "GetNodeInfo", "GetNodeDataView",
  ], "Inspects PCG graphs and instances"),
  ...entries(PCG, "mutate", [
    "CreateGraph", "SetGraphParams", "SetGraphDescription", "SpawnGraphInstance", "ExecuteGraphInstance",
    "SetGraphInstanceParams", "ResetGraphInstanceParams", "AddNode", "AddSubgraphNode", "UpdateNode", "SetNodeComment",
    "RepositionNode", "ConnectNodePins", "AddCommentBox", "UpdateCommentBox", "DrawSpline",
  ], "Changes or executes PCG content"),
  ...entries(PCG, "destructive", ["RemoveGraphParams", "RemoveNode", "DisconnectNodePins", "RemoveCommentBox"], "Removes PCG graph content"),
  ...entries(PCG_SPATIAL, "mutate", ["RunPCGInstantGraph"], "Executes a PCG graph against editor content"),

  ...entries(UMG, "read", [
    "GetWidgets", "GetNamedSlots", "ListWidgetBlueprints", "ListWidgetClasses", "GetWidgetClassInfo",
    "GetWidgetDescription", "GetWidgetTreeDepth",
  ], "Inspects UMG widget blueprints"),
  ...entries(UMG, "mutate", [
    "CreateWidgetBlueprint", "AddWidget", "SetNamedSlotContent", "MoveWidget", "RenameWidget", "ToggleWidgetAsVariable",
    "BindToEventProperty", "WrapWidgets", "AddUIComponent", "MoveUIComponent", "ReplaceWidgetWithTemplate",
    "ReplaceWidgetWithNamedSlot", "ReplaceWidgetWithChild", "CompileWidgetBlueprint",
  ], "Changes UMG widget blueprints"),
  ...entries(UMG, "destructive", ["RemoveWidget", "RemoveUIComponent"], "Removes UMG widget content"),
  ...entries(MVVM, "read", [
    "ListViewModels", "ListWidgetViewModels", "ListWidgetViewBindings", "ListConversionFunctions",
  ], "Inspects MVVM content"),
  ...entries(MVVM, "mutate", [
    "CreateViewModel", "AddViewModelProperty", "AddViewModelToWidget", "CreateViewBinding",
  ], "Changes MVVM content"),
  ...entries(MVVM, "destructive", ["RemoveWidgetViewBinding"], "Removes an MVVM binding"),

  ...entries(AUTOMATION, "ephemeral", ["DiscoverTests", "StopTests"], "Changes only automation-controller state"),
  ...entries(AUTOMATION, "read", ["ListTests", "GetTestResults", "GetTestStatus"], "Inspects Unreal automation tests"),
  ...entries(AUTOMATION, "mutate", ["RunTests", "RunTestsByFilter"], "Executes project automation code"),
  ...entries(SLATE, "read", ["Snapshot", "ListObservers", "Screenshot", "WaitFor"], "Inspects the Unreal Editor Slate UI"),
  ...entries(SLATE, "ephemeral", ["Observe", "Unobserve"], "Changes only transient Slate observation state"),

  ...entries(PROGRAMMATIC, "read", ["get_execution_environment"], "Inspects the programmatic execution environment"),
  ...entries(PROGRAMMATIC, "raw_python", ["execute_tool_script"], "Runs Epic's sandboxed programmatic tool script"),
]);

export interface DeniedPolicyEntry {
  toolset: string;
  tool: string;
  reason: string;
}

/** Exact UE 5.8 operations deliberately excluded from the capability surface. */
export const UE_5_8_DENIED: readonly DeniedPolicyEntry[] = Object.freeze([
  { toolset: ASSET, tool: "read_file", reason: "Bypasses the project read-only filesystem service" },
  { toolset: ASSET, tool: "write_file", reason: "Bypasses the prohibition on direct filesystem writes" },
  ...["Click", "Drag", "FillForm", "Hover", "PressKey", "SelectOption", "Type", "Windows"].map((tool) => ({
    toolset: SLATE,
    tool,
    reason: "Interactive Slate input is outside the content-operation boundary",
  })),
]);

export const POLICY_TOOLSETS = Object.freeze({
  SCENE, ACTOR, ASSET, OBJECT, BLUEPRINT, PRIMITIVE, STATIC_MESH, SKELETAL_MESH, TEXTURE,
  MATERIAL, MATERIAL_INSTANCE, DATA_ASSET, DATA_TABLE, CURVE_TABLE, STRING_TABLE, PROGRAMMATIC,
  PCG, PCG_SPATIAL, UMG, MVVM, AUTOMATION, SLATE,
});
