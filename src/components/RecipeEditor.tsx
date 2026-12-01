"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import Image from "next/image";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import {
  DndContext,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useAuth } from "@/components/AnonymousAuthProvider";
import { FolderPicker } from "@/components/FolderPicker";
import { fetchUserFolderRows } from "@/lib/folders";
import { deleteRecipePhotoByUrl, uploadRecipePhoto } from "@/lib/photo";
import {
  createManualRecipe,
  fetchRecipeById,
  updateUserRecipe,
} from "@/lib/recipes";
import type { Folder, Recipe, RecipeIngredient } from "@/types/recipe";

interface IngredientDraft {
  id: string;
  name: string;
  amount: string;
}

interface StepDraft {
  id: string;
  text: string;
}

function createEmptyIngredient(id: string): IngredientDraft {
  return { id, name: "", amount: "" };
}

function createEmptyStep(id: string): StepDraft {
  return { id, text: "" };
}

function CloseIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M6 6L18 18M18 6L6 18"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function GripIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M5 7H19M5 12H19M5 17H19"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

interface SortableIngredientRowProps {
  item: IngredientDraft;
  disabled: boolean;
  onChange: (id: string, field: "name" | "amount", value: string) => void;
  onRemove: (id: string) => void;
}

function SortableIngredientRow({
  item,
  disabled,
  onChange,
  onRemove,
}: SortableIngredientRowProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: item.id, disabled });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`flex items-center gap-1.5 rounded-xl bg-background ${
        isDragging ? "relative z-10 shadow-md ring-1 ring-line" : ""
      }`}
    >
      <button
        type="button"
        disabled={disabled}
        aria-label="재료 순서 이동"
        className="flex h-9 w-7 shrink-0 cursor-grab touch-none items-center justify-center text-muted active:cursor-grabbing disabled:opacity-40"
        {...attributes}
        {...listeners}
      >
        <GripIcon className="h-4 w-4" />
      </button>

      <input
        type="text"
        value={item.name}
        onChange={(event) => onChange(item.id, "name", event.target.value)}
        placeholder="재료"
        disabled={disabled}
        className="min-w-0 flex-1 rounded-xl border border-line bg-background px-3 py-2.5 text-sm text-foreground placeholder:text-muted focus:border-point focus:outline-none"
      />

      <input
        type="text"
        value={item.amount}
        onChange={(event) => onChange(item.id, "amount", event.target.value)}
        placeholder="양"
        disabled={disabled}
        className="w-20 shrink-0 rounded-xl border border-line bg-background px-2.5 py-2.5 text-sm text-foreground placeholder:text-muted focus:border-point focus:outline-none"
      />

      <button
        type="button"
        onClick={() => onRemove(item.id)}
        disabled={disabled}
        aria-label="재료 삭제"
        className="flex h-9 w-8 shrink-0 items-center justify-center rounded-lg text-muted disabled:opacity-40"
      >
        <CloseIcon className="h-4 w-4" />
      </button>
    </div>
  );
}

interface SortableStepRowProps {
  step: StepDraft;
  index: number;
  disabled: boolean;
  onChange: (id: string, value: string) => void;
  onRemove: (id: string) => void;
}

function SortableStepRow({
  step,
  index,
  disabled,
  onChange,
  onRemove,
}: SortableStepRowProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: step.id, disabled });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`flex items-start gap-1.5 rounded-xl bg-background ${
        isDragging ? "relative z-10 shadow-md ring-1 ring-line" : ""
      }`}
    >
      <button
        type="button"
        disabled={disabled}
        aria-label="단계 순서 이동"
        className="mt-1 flex h-9 w-7 shrink-0 cursor-grab touch-none items-center justify-center text-muted active:cursor-grabbing disabled:opacity-40"
        {...attributes}
        {...listeners}
      >
        <GripIcon className="h-4 w-4" />
      </button>

      <span className="mt-2.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-point-light text-xs font-bold text-foreground">
        {index + 1}
      </span>

      <textarea
        rows={2}
        value={step.text}
        onChange={(event) => onChange(step.id, event.target.value)}
        placeholder="단계 설명"
        disabled={disabled}
        className="min-w-0 flex-1 resize-y rounded-xl border border-line bg-background px-3 py-2.5 text-sm leading-relaxed text-foreground placeholder:text-muted focus:border-point focus:outline-none"
      />

      <button
        type="button"
        onClick={() => onRemove(step.id)}
        disabled={disabled}
        aria-label="단계 삭제"
        className="mt-1 flex h-9 w-8 shrink-0 items-center justify-center rounded-lg text-muted disabled:opacity-40"
      >
        <CloseIcon className="h-4 w-4" />
      </button>
    </div>
  );
}

interface RecipeEditorFormProps {
  mode: "create" | "edit";
  initialRecipe?: Recipe | null;
  defaultFolderId?: string | null;
}

function RecipeEditorForm({
  mode,
  initialRecipe,
  defaultFolderId = null,
}: RecipeEditorFormProps) {
  const router = useRouter();
  const { user, isReady } = useAuth();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const initialPhotoUrl = initialRecipe?.photo_url ?? null;
  const [photoUrl, setPhotoUrl] = useState<string | null>(initialPhotoUrl);
  const [name, setName] = useState<string>(initialRecipe?.name ?? "");
  const [folderId, setFolderId] = useState<string | null>(
    initialRecipe?.folder_id ?? defaultFolderId,
  );
  const [existingFolders, setExistingFolders] = useState<Folder[]>([]);

  const sensors = useSensors(
    useSensor(MouseSensor, {
      activationConstraint: { distance: 4 },
    }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 0, tolerance: 4 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  useEffect(() => {
    if (!isReady || !user) {
      return;
    }

    let active = true;
    fetchUserFolderRows(user.id)
      .then((list) => {
        if (active) {
          setExistingFolders(list);
        }
      })
      .catch((error) => {
        console.error("Failed to fetch folders:", error);
      });

    return () => {
      active = false;
    };
  }, [isReady, user]);

  const nextIdRef = useRef<number>(
    Math.max(
      initialRecipe?.ingredients.length ?? 0,
      initialRecipe?.steps.length ?? 0,
      1,
    ) + 1,
  );
  const [ingredients, setIngredients] = useState<IngredientDraft[]>(() => {
    if (initialRecipe && initialRecipe.ingredients.length > 0) {
      return initialRecipe.ingredients.map((item, index) => ({
        id: `ingredient-${index}`,
        name: item.name,
        amount: item.amount ?? "",
      }));
    }
    return [createEmptyIngredient("ingredient-0")];
  });
  const [steps, setSteps] = useState<StepDraft[]>(() => {
    if (initialRecipe && initialRecipe.steps.length > 0) {
      return initialRecipe.steps.map((text, index) => ({
        id: `step-${index}`,
        text,
      }));
    }
    return [createEmptyStep("step-0")];
  });

  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const uploadedUrlsRef = useRef<string[]>([]);

  const title = mode === "create" ? "새 레시피" : "레시피 수정";
  const canSave = name.trim().length > 0 && !isUploadingPhoto && !isSaving;

  function openPhotoPicker() {
    if (isUploadingPhoto || isSaving) {
      return;
    }
    fileInputRef.current?.click();
  }

  async function handlePhotoSelected(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) {
      return;
    }

    setIsUploadingPhoto(true);
    setErrorMessage("");

    try {
      const { publicUrl } = await uploadRecipePhoto(file, user?.id);
      const previousUrl = photoUrl;
      uploadedUrlsRef.current.push(publicUrl);
      setPhotoUrl(publicUrl);

      if (previousUrl && previousUrl !== initialPhotoUrl) {
        void deleteRecipePhotoByUrl(previousUrl);
      }
    } catch (error) {
      console.error("Failed to upload recipe photo:", error);
      setErrorMessage("사진을 올리지 못했어요");
    } finally {
      setIsUploadingPhoto(false);
    }
  }

  function handleRemovePhoto() {
    if (isUploadingPhoto || isSaving) {
      return;
    }
    const previousUrl = photoUrl;
    setPhotoUrl(null);

    if (previousUrl && previousUrl !== initialPhotoUrl) {
      void deleteRecipePhotoByUrl(previousUrl);
    }
  }

  function handleCancel() {
    for (const uploadedUrl of uploadedUrlsRef.current) {
      void deleteRecipePhotoByUrl(uploadedUrl);
    }
    uploadedUrlsRef.current = [];

    if (mode === "edit" && initialRecipe) {
      router.push(`/recipe/${initialRecipe.id}`);
    } else {
      router.push("/");
    }
  }

  function handleIngredientChange(
    id: string,
    field: "name" | "amount",
    value: string,
  ) {
    setIngredients((prev) =>
      prev.map((item) => (item.id === id ? { ...item, [field]: value } : item)),
    );
  }

  function handleRemoveIngredient(id: string) {
    setIngredients((prev) => prev.filter((item) => item.id !== id));
  }

  function handleAddIngredient() {
    const id = `ingredient-${nextIdRef.current}`;
    nextIdRef.current += 1;
    setIngredients((prev) => [...prev, createEmptyIngredient(id)]);
  }

  function handleIngredientDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) {
      return;
    }

    setIngredients((prev) => {
      const oldIndex = prev.findIndex((item) => item.id === active.id);
      const newIndex = prev.findIndex((item) => item.id === over.id);
      if (oldIndex === -1 || newIndex === -1) {
        return prev;
      }
      return arrayMove(prev, oldIndex, newIndex);
    });
  }

  function handleStepChange(id: string, value: string) {
    setSteps((prev) =>
      prev.map((item) => (item.id === id ? { ...item, text: value } : item)),
    );
  }

  function handleRemoveStep(id: string) {
    setSteps((prev) => prev.filter((item) => item.id !== id));
  }

  function handleAddStep() {
    const id = `step-${nextIdRef.current}`;
    nextIdRef.current += 1;
    setSteps((prev) => [...prev, createEmptyStep(id)]);
  }

  function handleStepDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) {
      return;
    }

    setSteps((prev) => {
      const oldIndex = prev.findIndex((item) => item.id === active.id);
      const newIndex = prev.findIndex((item) => item.id === over.id);
      if (oldIndex === -1 || newIndex === -1) {
        return prev;
      }
      return arrayMove(prev, oldIndex, newIndex);
    });
  }

  async function handleSave() {
    const trimmedName = name.trim();
    if (!trimmedName || isUploadingPhoto || isSaving) {
      return;
    }

    const cleanedIngredients: RecipeIngredient[] = ingredients
      .map((item) => ({
        name: item.name.trim(),
        amount: item.amount.trim() ? item.amount.trim() : null,
      }))
      .filter((item) => item.name.length > 0);

    const cleanedSteps: string[] = steps
      .map((item) => item.text.trim())
      .filter((text) => text.length > 0);

    setIsSaving(true);
    setErrorMessage("");

    try {
      let savedRecipe: Recipe;

      if (mode === "edit" && initialRecipe && user) {
        savedRecipe = await updateUserRecipe({
          recipeId: initialRecipe.id,
          userId: user.id,
          name: trimmedName,
          photoUrl,
          folderId,
          ingredients: cleanedIngredients,
          steps: cleanedSteps,
        });

        if (initialPhotoUrl && initialPhotoUrl !== photoUrl) {
          void deleteRecipePhotoByUrl(initialPhotoUrl);
        }
      } else {
        savedRecipe = await createManualRecipe({
          userId: user?.id,
          name: trimmedName,
          photoUrl,
          folderId,
          ingredients: cleanedIngredients,
          steps: cleanedSteps,
        });
      }

      uploadedUrlsRef.current = [];
      router.replace(`/recipe/${savedRecipe.id}`);
    } catch (error) {
      console.error("Failed to save recipe:", error);
      setErrorMessage("레시피를 저장하지 못했어요");
      setIsSaving(false);
    }
  }

  return (
    <div className="flex flex-1 flex-col bg-background">
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-line bg-background px-4 py-3.5">
        <button
          type="button"
          onClick={handleCancel}
          disabled={isSaving}
          className="px-1 py-1 text-sm font-medium text-foreground disabled:opacity-40"
        >
          취소
        </button>

        <h1 className="text-base font-bold tracking-tight text-foreground">
          {title}
        </h1>

        <button
          type="button"
          onClick={() => void handleSave()}
          disabled={!canSave}
          className="px-1 py-1 text-sm font-semibold text-point-ink transition-opacity disabled:opacity-40"
        >
          저장
        </button>
      </header>

      <main className="flex flex-1 flex-col px-5 pt-5 pb-12">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={(event) => void handlePhotoSelected(event)}
          className="hidden"
        />

        {photoUrl ? (
          <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl border border-line bg-placeholder">
            <Image
              src={photoUrl}
              alt={name || ""}
              fill
              unoptimized
              className="object-cover"
            />
            <div className="absolute right-3 bottom-3 flex items-center gap-2">
              <button
                type="button"
                onClick={openPhotoPicker}
                disabled={isUploadingPhoto || isSaving}
                className="rounded-full bg-background/90 px-3 py-1.5 text-xs font-semibold text-foreground shadow-sm disabled:opacity-40"
              >
                사진 변경
              </button>
              <button
                type="button"
                onClick={handleRemovePhoto}
                disabled={isUploadingPhoto || isSaving}
                className="rounded-full bg-background/90 px-3 py-1.5 text-xs font-semibold text-foreground shadow-sm disabled:opacity-40"
              >
                사진 삭제
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={openPhotoPicker}
            disabled={isUploadingPhoto || isSaving}
            className="flex aspect-[4/3] w-full items-center justify-center rounded-xl bg-placeholder text-sm font-medium text-muted disabled:opacity-60"
          >
            사진 추가
          </button>
        )}

        {errorMessage && (
          <p className="mt-3 text-xs text-danger">{errorMessage}</p>
        )}

        <div className="mt-5">
          <input
            type="text"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="레시피 이름"
            disabled={isSaving}
            className="w-full rounded-xl border border-line bg-background px-3.5 py-3 text-base font-medium text-foreground placeholder:text-muted focus:border-point focus:outline-none"
          />
        </div>

        <section className="mt-6">
          <FolderPicker
            folders={existingFolders}
            value={folderId}
            onChange={setFolderId}
            onFolderCreated={(created) => {
              setExistingFolders((prev) => [created, ...prev]);
            }}
            disabled={isSaving}
          />
        </section>

        <section className="mt-8">
          <h2 className="text-base font-bold tracking-tight text-foreground">
            재료
          </h2>

          <DndContext
            id="ingredients-dnd"
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleIngredientDragEnd}
          >
            <SortableContext
              items={ingredients.map((item) => item.id)}
              strategy={verticalListSortingStrategy}
            >
              <div className="mt-3 flex flex-col gap-2.5">
                {ingredients.map((item) => (
                  <SortableIngredientRow
                    key={item.id}
                    item={item}
                    disabled={isSaving}
                    onChange={handleIngredientChange}
                    onRemove={handleRemoveIngredient}
                  />
                ))}
              </div>
            </SortableContext>
          </DndContext>

          <button
            type="button"
            onClick={handleAddIngredient}
            disabled={isSaving}
            className="mt-3 text-sm font-semibold text-point-ink"
          >
            재료 추가
          </button>
        </section>

        <section className="mt-8">
          <h2 className="text-base font-bold tracking-tight text-foreground">
            만드는 법
          </h2>

          <DndContext
            id="steps-dnd"
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleStepDragEnd}
          >
            <SortableContext
              items={steps.map((step) => step.id)}
              strategy={verticalListSortingStrategy}
            >
              <div className="mt-3 flex flex-col gap-3">
                {steps.map((step, index) => (
                  <SortableStepRow
                    key={step.id}
                    step={step}
                    index={index}
                    disabled={isSaving}
                    onChange={handleStepChange}
                    onRemove={handleRemoveStep}
                  />
                ))}
              </div>
            </SortableContext>
          </DndContext>

          <button
            type="button"
            onClick={handleAddStep}
            disabled={isSaving}
            className="mt-3 text-sm font-semibold text-point-ink"
          >
            단계 추가
          </button>
        </section>
      </main>
    </div>
  );
}

export function NewRecipeEditor() {
  const searchParams = useSearchParams();
  const folderIdParam = searchParams.get("folderId");
  return (
    <RecipeEditorForm
      mode="create"
      defaultFolderId={folderIdParam || null}
    />
  );
}

export function EditRecipeEditor() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { user, isReady } = useAuth();
  const recipeId = typeof params?.id === "string" ? params.id : "";

  const [recipe, setRecipe] = useState<Recipe | null>(null);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const currentKey = user && recipeId ? `${user.id}:${recipeId}` : null;

  useEffect(() => {
    if (!isReady || !user || !recipeId) {
      return;
    }

    let active = true;
    const key = `${user.id}:${recipeId}`;

    fetchRecipeById(recipeId, user.id)
      .then((found) => {
        if (active) {
          setRecipe(found);
          setLoadedKey(key);
        }
      })
      .catch((error) => {
        console.error("Failed to fetch recipe for edit:", error);
        if (active) {
          setRecipe(null);
          setLoadedKey(key);
        }
      });

    return () => {
      active = false;
    };
  }, [isReady, user, recipeId]);

  const isLoading =
    !isReady || (currentKey !== null && loadedKey !== currentKey);

  if (isLoading) {
    return (
      <div className="flex flex-1 flex-col bg-background">
        <header className="flex items-center justify-between border-b border-line px-4 py-3.5">
          <span className="text-sm font-medium text-muted">취소</span>
          <span className="text-base font-bold text-foreground">
            레시피 수정
          </span>
          <span className="text-sm font-semibold text-point-ink opacity-40">
            저장
          </span>
        </header>
        <div className="px-5 pt-5">
          <div className="aspect-[4/3] w-full animate-pulse rounded-xl bg-placeholder" />
          <div className="mt-5 h-12 w-full animate-pulse rounded-xl bg-placeholder" />
        </div>
      </div>
    );
  }

  if (!recipe) {
    return (
      <div className="flex flex-1 flex-col bg-background">
        <header className="flex items-center justify-between border-b border-line px-4 py-3.5">
          <button
            type="button"
            onClick={() => router.push("/")}
            className="px-1 py-1 text-sm font-medium text-foreground"
          >
            취소
          </button>
          <span className="text-base font-bold text-foreground">
            레시피 수정
          </span>
          <span className="w-8" />
        </header>
        <main className="flex flex-1 items-center justify-center px-5 pb-20 text-center">
          <p className="text-[15px] font-medium text-foreground">
            레시피를 찾을 수 없어요
          </p>
        </main>
      </div>
    );
  }

  return (
    <RecipeEditorForm key={recipe.id} mode="edit" initialRecipe={recipe} />
  );
}
