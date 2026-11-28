"use client";

import { useState } from "react";
import Image from "next/image";
import { BowlIcon } from "@/components/BowlIcon";
import { CourseSequence } from "@/components/CourseSequence";
import { getRecipeCardImageUrl } from "@/components/RecipeCover";
import { flattenCourseTree, type CourseTreeData } from "@/lib/course-tree";

const MAX_BACK_CARDS = 3;
const STACK_OFFSET_PX = 6;
const BACK_CARD_BG_CLASSES = ["bg-background", "bg-[#FAF8F6]", "bg-[#F4F1EE]"];

interface CourseStackProps {
  tree: CourseTreeData;
}

export function CourseStack({ tree }: CourseStackProps) {
  const [isExpanded, setIsExpanded] = useState(false);

  const meals = flattenCourseTree(tree);
  const rootRecipe = tree.root.recipe;
  const rootName = rootRecipe.name?.trim() || "";
  const coverImageUrl = getRecipeCardImageUrl(rootRecipe);
  const backCardCount = Math.min(
    Math.max(meals.length - 1, 0),
    MAX_BACK_CARDS,
  );
  const stackPad = backCardCount * STACK_OFFSET_PX;

  return (
    <div className="flex flex-col">
      <button
        type="button"
        onClick={() => setIsExpanded((prev) => !prev)}
        aria-expanded={isExpanded}
        className="flex w-full flex-col text-left"
      >
        <div
          className="relative w-full"
          style={{
            paddingTop: `${stackPad}px`,
            paddingRight: `${stackPad}px`,
          }}
        >
          <div className="relative aspect-[4/3] w-full">
            {Array.from({ length: backCardCount }).map((_, idx) => {
              const layer = backCardCount - idx;
              const offset = layer * STACK_OFFSET_PX;
              const bgClass =
                BACK_CARD_BG_CLASSES[layer - 1] ?? "bg-background";

              return (
                <div
                  key={layer}
                  aria-hidden="true"
                  className={`pointer-events-none absolute inset-0 rounded-2xl border border-line ${bgClass} shadow-[0_2px_6px_rgba(31,26,23,0.04)]`}
                  style={{
                    transform: `translate(${offset}px, -${offset}px)`,
                  }}
                />
              );
            })}

            <div
              className={`relative z-10 h-full w-full overflow-hidden rounded-2xl border border-line shadow-[0_2px_8px_rgba(31,26,23,0.06)] ${
                coverImageUrl
                  ? "bg-placeholder"
                  : "flex items-center justify-center bg-tomato-light"
              }`}
            >
              {coverImageUrl ? (
                <Image
                  src={coverImageUrl}
                  alt={rootName}
                  fill
                  unoptimized
                  className="object-cover"
                />
              ) : (
                <BowlIcon className="h-12 w-12 text-tomato" />
              )}
            </div>
          </div>
        </div>

        <p className="mt-3 truncate text-[15px] font-bold leading-snug text-foreground">
          {rootName} 코스
        </p>
        <p className="mt-0.5 flex w-full min-w-0 items-baseline text-xs text-muted">
          {rootName ? (
            <>
              <span className="min-w-0 truncate">{rootName}</span>
              <span className="shrink-0">&nbsp;재료로 {meals.length}끼</span>
            </>
          ) : (
            <span>{meals.length}끼</span>
          )}
        </p>
      </button>

      <div
        className={`grid transition-[grid-template-rows,opacity] duration-150 ease-out ${
          isExpanded
            ? "mt-3 grid-rows-[1fr] opacity-100"
            : "grid-rows-[0fr] opacity-0"
        }`}
      >
        <div className="overflow-hidden">
          <CourseSequence tree={tree} />
        </div>
      </div>
    </div>
  );
}
