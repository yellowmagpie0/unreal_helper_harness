import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { UE_5_8_DENIED, UE_5_8_POLICY } from "./manifest.ts";

const PYTHON_ROOT = "Plugins/Experimental/Toolsets/EditorToolset/Content/Python/editor_toolset/toolsets";

export const SOURCE_PATHS: Readonly<Record<string, string>> = Object.freeze({
  "editor_toolset.toolsets.scene.SceneTools": `${PYTHON_ROOT}/scene.py`,
  "editor_toolset.toolsets.actor.ActorTools": `${PYTHON_ROOT}/actor.py`,
  "editor_toolset.toolsets.asset.AssetTools": `${PYTHON_ROOT}/asset.py`,
  "editor_toolset.toolsets.object.ObjectTools": `${PYTHON_ROOT}/object.py`,
  "editor_toolset.toolsets.blueprint.BlueprintTools": `${PYTHON_ROOT}/blueprint.py`,
  "editor_toolset.toolsets.primitive.PrimitiveTools": `${PYTHON_ROOT}/primitive.py`,
  "editor_toolset.toolsets.static_mesh.StaticMeshTools": `${PYTHON_ROOT}/static_mesh.py`,
  "editor_toolset.toolsets.skeletal_mesh.SkeletalMeshTools": `${PYTHON_ROOT}/skeletal_mesh.py`,
  "editor_toolset.toolsets.texture.TextureTools": `${PYTHON_ROOT}/texture.py`,
  "editor_toolset.toolsets.material.MaterialTools": `${PYTHON_ROOT}/material.py`,
  "editor_toolset.toolsets.material_instance.MaterialInstanceTools": `${PYTHON_ROOT}/material_instance.py`,
  "editor_toolset.toolsets.data_asset.DataAssetTools": `${PYTHON_ROOT}/data_asset.py`,
  "editor_toolset.toolsets.data_table.DataTableTools": `${PYTHON_ROOT}/data_table.py`,
  "editor_toolset.toolsets.curve_table.CurveTableTools": `${PYTHON_ROOT}/curve_table.py`,
  "editor_toolset.toolsets.string_table.StringTableTools": `${PYTHON_ROOT}/string_table.py`,
  "editor_toolset.toolsets.programmatic.ProgrammaticToolset": `${PYTHON_ROOT}/programmatic.py`,
  "PCGToolset.PCGToolset": "Plugins/Experimental/Toolsets/PCGToolset/Source/PCGToolset/Public/PCGToolset.h",
  "PCGToolset.PCGSpatialToolset": "Plugins/Experimental/Toolsets/PCGToolset/Source/PCGToolset/Public/PCGSpatialToolset.h",
  "UMGToolSet.UMGToolSet": "Plugins/Experimental/Toolsets/UMGToolSet/Source/UMGToolSet/Private/UMGToolSet.h",
  "MVVMToolset.MVVMToolset": "Plugins/Experimental/Toolsets/MVVMToolset/Source/MVVMToolset/Private/MVVMToolset/MVVMToolset.h",
  "AutomationTestToolset.AutomationTestToolset": "Plugins/Experimental/Toolsets/AutomationTestToolset/Source/AutomationTestToolset/Public/AutomationTestToolset.h",
  "SlateInspectorToolset.SlateInspectorToolset": "Plugins/Experimental/Toolsets/SlateInspectorToolset/Source/SlateInspectorToolset/Public/SlateInspectorToolset.h",
});

export function pythonToolCalls(source: string): Set<string> {
  return new Set([...source.matchAll(/@(?:toolset_registry\.)?tool_call(?:\([^)]*\))?\s+@staticmethod\s+(?:async\s+)?def\s+([A-Za-z_]\w*)\s*\(/gu)]
    .map((match) => match[1]!)
    .filter(Boolean));
}

export function cppToolCalls(source: string): Set<string> {
  const tools = new Set<string>();
  const declarations = source.split(/(?=UFUNCTION\s*\()/gu).slice(1);
  for (const declaration of declarations) {
    const header = declaration.slice(0, declaration.indexOf(";") + 1);
    if (!/AICallable/u.test(header)) continue;
    const match = /\bstatic\s+[\s\S]*?\b([A-Za-z_]\w*)\s*\(/u.exec(header);
    if (match?.[1]) tools.add(match[1]);
  }
  return tools;
}

export interface SourceAuditResult {
  checked: number;
  denied: number;
  missing: Array<{ toolset: string; tool: string; source: string }>;
  unclassified: Array<{ toolset: string; tool: string; source: string }>;
}

export function configuredEngineRoot(
  args: readonly string[],
  env: Readonly<Record<string, string | undefined>>,
): string | undefined {
  return args[0] ?? env.UNREAL_ENGINE_ROOT ?? env.UE_ENGINE_ROOT;
}

export async function auditPolicySources(engineRoot: string): Promise<SourceAuditResult> {
  const available = new Map<string, Set<string>>();
  for (const [toolset, relativePath] of Object.entries(SOURCE_PATHS)) {
    const source = await readFile(join(engineRoot, relativePath), "utf8");
    available.set(toolset, relativePath.endsWith(".py") ? pythonToolCalls(source) : cppToolCalls(source));
  }
  const missing = UE_5_8_POLICY.flatMap((entry) => {
    const source = SOURCE_PATHS[entry.toolset];
    return source && !available.get(entry.toolset)?.has(entry.tool)
      ? [{ toolset: entry.toolset, tool: entry.tool, source }]
      : [];
  });
  const classified = new Set([
    ...UE_5_8_POLICY.map((entry) => `${entry.toolset}\u0000${entry.tool}`),
    ...UE_5_8_DENIED.map((entry) => `${entry.toolset}\u0000${entry.tool}`),
  ]);
  const unclassified = [...available.entries()].flatMap(([toolset, tools]) => {
    const source = SOURCE_PATHS[toolset]!;
    return [...tools]
      .filter((tool) => !classified.has(`${toolset}\u0000${tool}`))
      .map((tool) => ({ toolset, tool, source }));
  });
  return { checked: UE_5_8_POLICY.length, denied: UE_5_8_DENIED.length, missing, unclassified };
}
