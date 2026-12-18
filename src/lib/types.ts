// Shapes from the Hevy public API (developers.hevy.com/docs).

export type SetType = 'normal' | 'warmup' | 'dropset' | 'failure';

export interface HevySet {
  index: number;
  type: SetType;
  weight_kg: number | null;
  reps: number | null;
  distance_meters: number | null;
  duration_seconds: number | null;
  rpe: number | null;
  custom_metric?: number | null;
}

export interface HevyExercise {
  index: number;
  title: string;
  notes?: string | null;
  exercise_template_id: string;
  superset_id: number | null;
  sets: HevySet[];
}

export interface HevyWorkout {
  id: string;
  title: string;
  routine_id?: string | null;
  description: string | null;
  start_time: string;
  end_time: string;
  updated_at: string;
  created_at: string;
  exercises: HevyExercise[];
}

export interface HevyExerciseTemplate {
  id: string;
  title: string;
  type: string;
  primary_muscle_group: string;
  secondary_muscle_groups: string[];
  equipment?: string | null;
  is_custom: boolean;
}

export interface WorkoutsPage {
  page: number;
  page_count: number;
  workouts: HevyWorkout[];
}

export type WorkoutEvent =
  | { type: 'updated'; workout: HevyWorkout }
  | { type: 'deleted'; id: string; deleted_at: string };

export interface EventsPage {
  page: number;
  page_count: number;
  events: WorkoutEvent[];
}

export interface TemplatesPage {
  page: number;
  page_count: number;
  exercise_templates: HevyExerciseTemplate[];
}

// ---------- the app's own flattened model ----------

export type Unit = 'kg' | 'lb';

/** One logged set, flattened with everything needed to search and display it. */
export interface SetRow {
  id: string; // workoutId:exerciseIndex:setIndex
  workoutId: string;
  workoutTitle: string;
  date: number; // workout start, epoch ms
  exerciseIndex: number;
  exercise: string;
  templateId: string;
  muscle: string;
  secondaryMuscles: string[];
  equipment: string;
  exerciseType: string;
  setIndex: number;
  /** 1-based number among this exercise's sets in the workout */
  setNumber: number;
  type: SetType;
  weightKg: number | null;
  reps: number | null;
  rpe: number | null;
  distanceM: number | null;
  durationS: number | null;
  /** Estimated one-rep max in kg (Epley), only for weighted sets of 1 to 12 reps */
  e1rm: number | null;
  volumeKg: number;
  note: string;
  /** the workout's own description */
  workoutNote: string;
  /** Personal records this set set at the time it was logged */
  prs: PrKind[];
}

export type PrKind = 'weight' | 'e1rm' | 'reps' | 'volume';

export interface Profile {
  userId: string;
  username: string;
  profilePic: string | null;
}
