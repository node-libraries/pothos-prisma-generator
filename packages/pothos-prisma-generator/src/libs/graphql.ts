import type {
  FieldNode,
  FragmentDefinitionNode,
  GraphQLResolveInfo,
  SelectionNode,
} from "graphql";

function getDepthFromSelection(
  selection: SelectionNode | FieldNode,
  currentDepth: number,
  fragments: Record<string, FragmentDefinitionNode>,
  visitedFragments = new Set<string>(),
): number {
  if (selection.kind === "Field") {
    if (selection.name.value === "__typename") return currentDepth;
    if (selection.selectionSet) {
      const childDepths = selection.selectionSet.selections.map((sel) =>
        getDepthFromSelection(
          sel,
          currentDepth + 1,
          fragments,
          visitedFragments,
        ),
      );
      return Math.max(currentDepth, ...childDepths);
    }
    return currentDepth;
  }
  if (selection.kind === "InlineFragment") {
    const childDepths = selection.selectionSet.selections.map((sel) =>
      getDepthFromSelection(sel, currentDepth, fragments, visitedFragments),
    );
    return childDepths.length
      ? Math.max(currentDepth, ...childDepths)
      : currentDepth;
  }
  if (selection.kind === "FragmentSpread") {
    const fragName = selection.name.value;
    if (visitedFragments.has(fragName)) return currentDepth;
    const fragment = fragments[fragName];
    if (!fragment) return currentDepth;
    visitedFragments.add(fragName);
    const childDepths = fragment.selectionSet.selections.map((sel) =>
      getDepthFromSelection(sel, currentDepth, fragments, visitedFragments),
    );
    visitedFragments.delete(fragName);
    return childDepths.length
      ? Math.max(currentDepth, ...childDepths)
      : currentDepth;
  }
  return currentDepth;
}

export function getQueryDepth(info: GraphQLResolveInfo): number {
  const depths = info.fieldNodes.map((node) =>
    getDepthFromSelection(node, 1, info.fragments),
  );
  return Math.max(1, ...depths);
}
