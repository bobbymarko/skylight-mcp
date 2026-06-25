import { getClient } from "../client.js";
import type {
  ChoresResponse,
  ChoreResponse,
  ChoreResource,
  CategoryResource,
} from "../types.js";

export interface GetChoresOptions {
  after?: string;
  before?: string;
  includeLate?: boolean;
  filterLinkedToProfile?: boolean;
}

export interface GetChoresResult {
  chores: ChoreResource[];
  categories: CategoryResource[];
}

/**
 * Get chores for a date range
 */
export async function getChores(options: GetChoresOptions = {}): Promise<GetChoresResult> {
  const client = getClient();
  const params: Record<string, string | boolean | undefined> = {
    after: options.after,
    before: options.before,
    include_late: options.includeLate,
  };

  if (options.filterLinkedToProfile) {
    params.filter = "linked_to_profile";
  }

  const response = await client.get<ChoresResponse>(
    "/api/frames/{frameId}/chores",
    params
  );

  return {
    chores: response.data,
    categories: response.included ?? [],
  };
}

export interface CreateChoreOptions {
  summary: string;
  start: string;
  startTime?: string;
  status?: string;
  recurring?: boolean;
  recurrenceSet?: string;
  /** Single assignee category id. Prefer `categoryIds` for one-or-more assignees. */
  categoryId?: string;
  /** One or more assignee category ids. Empty/omitted creates an unassigned task. */
  categoryIds?: string[];
  /** Chore-only: place the chore in the shared "Up For Grabs" pool (unassigned). */
  upForGrabs?: boolean;
  /** false = Chore (default), true = Routine. */
  routine?: boolean;
  /** Routine-only: enable Habit tracking (sent as `track_habit`; only valid when routine=true). */
  trackHabit?: boolean;
  rewardPoints?: number;
  emojiIcon?: string;
}

/**
 * Create a new chore
 */
export async function createChore(options: CreateChoreOptions): Promise<ChoreResource> {
  const client = getClient();

  // The Skylight API uses a flat request body (not JSON:API format)
  const body: Record<string, unknown> = {
    summary: options.summary,
    start: options.start,
    start_time: options.startTime ?? null,
    recurring: options.recurring ?? false,
    routine: options.routine ?? false,
    reward_points: options.rewardPoints ?? null,
    emoji_icon: options.emojiIcon ?? null,
  };

  // Assignment: a task is either "Up For Grabs" (chore-only, unassigned pool)
  // or assigned to one or more categories via the category_ids array. Never both.
  if (options.upForGrabs) {
    body.up_for_grabs = true;
  } else {
    const categoryIds =
      options.categoryIds && options.categoryIds.length > 0
        ? options.categoryIds
        : options.categoryId
          ? [options.categoryId]
          : [];
    if (categoryIds.length > 0) {
      body.category_ids = categoryIds;
      // Keep the legacy singular field populated for single-assignee callers.
      if (categoryIds.length === 1) {
        body.category_id = categoryIds[0];
      }
    }
  }

  // Habit is a Routine-only toggle, written on create as `track_habit`.
  if (options.routine && options.trackHabit) {
    body.track_habit = true;
  }

  if (options.recurrenceSet) {
    body.recurrence_set = [options.recurrenceSet];
  }

  // create_multiple returns { data: ChoreResource[] }
  const response = await client.post<{ data: ChoreResource[] }>(
    "/api/frames/{frameId}/chores/create_multiple",
    body
  );

  return response.data[0];
}

export interface UpdateChoreOptions {
  summary?: string;
  start?: string;
  startTime?: string | null;
  status?: string;
  recurring?: boolean;
  recurrenceSet?: string | null;
  categoryId?: string | null;
  categoryIds?: string[] | null;
  routine?: boolean;
  upForGrabs?: boolean;
  trackHabit?: boolean;
  rewardPoints?: number | null;
  emojiIcon?: string | null;
}

/**
 * Update an existing chore
 */
export async function updateChore(
  choreId: string,
  options: UpdateChoreOptions
): Promise<ChoreResource> {
  const client = getClient();

  // The Skylight PUT endpoint uses a flat request body (not JSON:API format),
  // the same as create_multiple. A nested { data: { attributes } } body is
  // accepted with a 200 but silently ignored, so the chore never changes.
  const body: Record<string, unknown> = {};

  if (options.summary !== undefined) body.summary = options.summary;
  if (options.start !== undefined) body.start = options.start;
  if (options.startTime !== undefined) body.start_time = options.startTime;
  // The API's completed value is "complete", not "completed".
  if (options.status !== undefined) {
    body.status = options.status === "completed" ? "complete" : options.status;
  }
  if (options.recurring !== undefined) body.recurring = options.recurring;
  if (options.routine !== undefined) body.routine = options.routine;
  if (options.upForGrabs !== undefined) body.up_for_grabs = options.upForGrabs;
  if (options.trackHabit !== undefined) body.track_habit = options.trackHabit;
  if (options.recurrenceSet !== undefined) body.recurrence_set = options.recurrenceSet;
  if (options.rewardPoints !== undefined) body.reward_points = options.rewardPoints;
  if (options.emojiIcon !== undefined) body.emoji_icon = options.emojiIcon;

  // Category is a flat field on this endpoint. Prefer the multi-assignee array
  // when provided; fall back to the legacy singular field.
  if (options.categoryIds !== undefined) {
    const ids = options.categoryIds ?? [];
    body.category_ids = ids;
    body.category_id = ids.length === 1 ? ids[0] : null;
  } else if (options.categoryId !== undefined) {
    body.category_id = options.categoryId;
    if (options.categoryId) {
      body.category_ids = [options.categoryId];
    }
  }

  const response = await client.request<ChoreResponse>(
    `/api/frames/{frameId}/chores/${choreId}`,
    { method: "PUT", body }
  );

  return response.data;
}

export interface UpdateChoreTemplateOptions {
  summary?: string;
  reward_points?: number | null;
  emoji_icon?: string | null;
  recurrence_set?: string | null;
  category_id?: string | null;
  routine?: boolean;
}

/**
 * Update a recurring chore template without splitting the series.
 *
 * Uses PATCH with a flat body on the base template ID (no date suffix).
 * This updates all future instances of the recurring series, unlike PUT
 * on an instance ID which splits the series.
 */
export async function updateChoreTemplate(
  templateId: string,
  attrs: UpdateChoreTemplateOptions
): Promise<ChoreResource> {
  const client = getClient();
  const body: Record<string, unknown> = {};

  if (attrs.summary !== undefined) body.summary = attrs.summary;
  if (attrs.reward_points !== undefined) body.reward_points = attrs.reward_points;
  if (attrs.emoji_icon !== undefined) body.emoji_icon = attrs.emoji_icon;
  if (attrs.recurrence_set !== undefined) body.recurrence_set = attrs.recurrence_set;
  if (attrs.category_id !== undefined) body.category_id = attrs.category_id;
  if (attrs.routine !== undefined) body.routine = attrs.routine;

  const response = await client.request<ChoreResponse>(
    `/api/frames/{frameId}/chores/${templateId}`,
    { method: "PATCH", body }
  );

  return response.data;
}

/**
 * Delete a chore
 */
export async function deleteChore(choreId: string, applyTo?: string): Promise<void> {
  const client = getClient();
  const url = applyTo
    ? `/api/frames/{frameId}/chores/${choreId}?apply_to=${encodeURIComponent(applyTo)}`
    : `/api/frames/{frameId}/chores/${choreId}`;
  await client.request(url, { method: "DELETE" });
}
