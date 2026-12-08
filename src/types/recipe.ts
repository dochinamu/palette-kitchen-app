export type RecipeSource =
  | "youtube"
  | "image"
  | "manual"
  | "web"
  | "instagram"
  | "tiktok"
  | "text";

export interface Folder {
  id: string;
  user_id: string;
  name: string;
  created_at: string;
}

export interface RecipeIngredient {
  name: string;
  amount: string | null;
}

export interface CourseVideo {
  video_id: string;
  title: string;
  channel_title: string;
  thumbnail_url: string;
  view_count: number;
  url: string;
}

export interface CourseMenuSuggestion {
  name: string;
  reused_ingredients: string[];
  extra_ingredients: string[];
  video: CourseVideo | null;
}

/** 코스 화면에서 "이 코스로 할게요"로 고른 다음 끼니. */
export interface CourseSavedMenu {
  name: string;
  video_id: string;
}

export interface CourseApiResponse {
  menus: CourseMenuSuggestion[];
}

export interface Recipe {
  id: string;
  user_id: string;
  video_url: string | null;
  video_id: string | null;
  source_url: string | null;
  photo_url: string | null;
  source: RecipeSource;
  folder: string | null;
  folder_id: string | null;
  name: string | null;
  start_seconds: number | null;
  ingredients: RecipeIngredient[];
  steps: string[];
  course_from: string | null;
  course_suggestions: CourseMenuSuggestion[] | null;
  course_generated_at: string | null;
  course_saved_at?: string | null;
  course_saved_menus?: CourseSavedMenu[] | null;
  created_at: string;
  updated_at: string | null;
}

export type NewRecipe = Omit<Recipe, "id" | "user_id" | "created_at" | "updated_at"> & {
  user_id?: string;
};

export interface ExtractedRecipe {
  name: string;
  start: string;
  start_seconds: number | null;
  ingredients: RecipeIngredient[];
  steps: string[];
}

export interface ReadRecipesResponse {
  video_id: string;
  video_url: string;
  recipes: ExtractedRecipe[];
}

export interface ExtractedImageRecipe {
  name: string;
  ingredients: RecipeIngredient[];
  steps: string[];
}

export interface ReadImageRecipesResponse {
  recipes: ExtractedImageRecipe[];
}

export interface ImportedRecipeItem {
  name: string;
  start?: string;
  start_seconds?: number | null;
  ingredients: RecipeIngredient[];
  steps: string[];
}

export interface ImportApiResponse {
  source: Exclude<RecipeSource, "manual" | "image">;
  source_url: string | null;
  video_id?: string | null;
  video_url?: string | null;
  thumbnail_url?: string | null;
  recipes: ImportedRecipeItem[];
}
