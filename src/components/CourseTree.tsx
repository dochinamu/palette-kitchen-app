import Image from "next/image";
import Link from "next/link";
import { getRecipeCardImageUrl } from "@/components/RecipeCover";
import type { CourseTreeData, CourseTreeNode } from "@/lib/course-tree";

const MAX_INDENT_DEPTH = 3;

interface CourseTreeProps {
  tree: CourseTreeData;
  currentRecipeId?: string | null;
}

function CourseCard({
  node,
  isRoot,
  isCurrent,
}: {
  node: CourseTreeNode;
  isRoot: boolean;
  isCurrent: boolean;
}) {
  const imageUrl = getRecipeCardImageUrl(node.recipe);
  const sharedText = !isRoot ? node.sharedIngredients.join(", ") : "";

  return (
    <Link
      href={`/recipe/${node.recipe.id}`}
      className={`flex min-w-0 items-center gap-3 rounded-xl bg-background px-2.5 py-2 ${
        isCurrent ? "border-2 border-tomato" : "border border-line"
      }`}
    >
      <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-lg bg-placeholder">
        {imageUrl ? (
          <Image
            src={imageUrl}
            alt={node.recipe.name ?? ""}
            fill
            unoptimized
            className="object-cover"
          />
        ) : null}
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="min-w-0 truncate text-sm font-semibold leading-snug text-foreground">
            {node.recipe.name}
          </span>
          {isRoot && (
            <span className="shrink-0 text-xs text-muted">첫 끼</span>
          )}
        </div>
        {sharedText && (
          <p className="mt-0.5 truncate text-xs text-muted">{sharedText}</p>
        )}
      </div>
    </Link>
  );
}

function CourseTreeBranch({
  nodes,
  depth,
  currentRecipeId,
}: {
  nodes: CourseTreeNode[];
  depth: number;
  currentRecipeId?: string | null;
}) {
  if (nodes.length === 0) {
    return null;
  }

  const shouldIndent = depth <= MAX_INDENT_DEPTH;

  return (
    <ul className={shouldIndent ? "pl-6" : ""}>
      {nodes.map((node, index) => {
        const isLast = index === nodes.length - 1;
        const isCurrent = Boolean(
          currentRecipeId && node.recipe.id === currentRecipeId,
        );

        return (
          <li key={node.recipe.id} className="relative pt-2.5">
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute top-0 -left-[14px] w-[1.5px] bg-[#F2B8B2] ${
                isLast ? "h-[40.5px]" : "bottom-0"
              }`}
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-[39px] -left-[14px] h-[1.5px] w-[14px] bg-[#F2B8B2]"
            />

            <CourseCard node={node} isRoot={false} isCurrent={isCurrent} />

            {node.children.length > 0 && (
              <CourseTreeBranch
                nodes={node.children}
                depth={depth + 1}
                currentRecipeId={currentRecipeId}
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function CourseTree({ tree, currentRecipeId = null }: CourseTreeProps) {
  const isRootCurrent = Boolean(
    currentRecipeId && tree.root.recipe.id === currentRecipeId,
  );

  return (
    <div className="flex flex-col">
      <CourseCard node={tree.root} isRoot={true} isCurrent={isRootCurrent} />
      {tree.root.children.length > 0 && (
        <CourseTreeBranch
          nodes={tree.root.children}
          depth={1}
          currentRecipeId={currentRecipeId}
        />
      )}
    </div>
  );
}
