import { z } from 'zod';
import { dateString } from '../constants';

export type SetActivityNameDto = {
  activityId: number;
  name: string;
};

export const setActivityNameSchema = z.object({
  activityId: z.number().positive().describe('The Garmin activity ID'),
  name: z.string().describe('New name for the activity'),
});

export type CreateManualActivityDto = {
  activityName: string;
  activityTypeKey: string;
  startTimeLocal: string;
  duration: number;
  distance?: number;
  timezone?: string;
  privacy?: string;
};

export const createManualActivitySchema = z.object({
  activityName: z.string().describe('Name for the activity (e.g. "Morning Run")'),
  activityTypeKey: z
    .string()
    .describe(
      'Activity type key (e.g. running, cycling, swimming). Use get_activity_types to see all options',
    ),
  startTimeLocal: z
    .string()
    .describe('Start time in local time, ISO 8601 format (e.g. "2024-01-15T08:30:00.000")'),
  duration: z.number().positive().describe('Duration in seconds'),
  distance: z.number().min(0).optional().describe('Distance in meters'),
  timezone: z
    .string()
    .optional()
    .describe('IANA timezone (e.g. "America/New_York"). Defaults to "America/Bogota"'),
  privacy: z
    .enum(['private', 'subscribers', 'public'])
    .optional()
    .describe('Activity visibility. Defaults to "private"'),
});

export type DeleteActivityDto = {
  activityId: number;
};

export const deleteActivitySchema = z.object({
  activityId: z.number().positive().describe('The Garmin activity ID to delete'),
});

export type AddWeighInDto = {
  weight: number;
  unitKey?: string;
  date?: string;
};

export const addWeighInSchema = z.object({
  weight: z.number().positive().max(700).describe('Weight value'),
  unitKey: z
    .enum(['kg', 'lbs'])
    .default('kg')
    .optional()
    .describe('Weight unit: kg or lbs. Defaults to kg'),
  date: dateString.optional().describe('Date in YYYY-MM-DD format. Defaults to today'),
});

export type SetHydrationDto = {
  date?: string;
  valueMl: number;
};

export const setHydrationSchema = z.object({
  date: dateString.optional().describe('Date in YYYY-MM-DD format. Defaults to today'),
  valueMl: z.number().min(0).max(20000).describe('Hydration value in milliliters'),
});

export type SetBloodPressureDto = {
  systolic: number;
  diastolic: number;
  pulse: number;
  timestamp?: string;
  notes?: string;
};

export const setBloodPressureSchema = z.object({
  systolic: z.number().positive().max(300).describe('Systolic pressure (mmHg)'),
  diastolic: z.number().positive().max(200).describe('Diastolic pressure (mmHg)'),
  pulse: z.number().positive().max(300).describe('Pulse rate (bpm)'),
  timestamp: z
    .string()
    .optional()
    .describe('Measurement timestamp in ISO 8601 format. Defaults to now'),
  notes: z.string().optional().describe('Optional notes about the measurement'),
});

export type GearActivityDto = {
  gearUuid: string;
  activityId: number;
};

export const gearActivitySchema = z.object({
  gearUuid: z.string().uuid().describe('The UUID of the gear item'),
  activityId: z.number().positive().describe('The Garmin activity ID'),
});

export type CreateRunningWorkoutDto = {
  workoutName: string;
  distanceKm: number;
  description?: string;
};

export const createRunningWorkoutSchema = z.object({
  workoutName: z.string().describe('Name for the workout (e.g. "Easy 7km")'),
  distanceKm: z.number().positive().describe('Distance in kilometers (e.g. 7 for 7km)'),
  description: z.string().optional().describe('Optional description for the workout'),
});

export type WorkoutStepTypeDto = 'warmup' | 'interval' | 'recovery' | 'cooldown' | 'rest';

export type WorkoutExecutableStepDto = {
  type: 'step';
  stepType: WorkoutStepTypeDto;
  durationSeconds: number;
  targetType?: 'hr_custom';
  hrMin?: number;
  hrMax?: number;
};

export type WorkoutRepeatStepDto = {
  type: 'repeat';
  iterations: number;
  steps: WorkoutExecutableStepDto[];
};

export type CreateStructuredWorkoutDto = {
  workoutName: string;
  sportType: 'running' | 'cardio';
  steps: (WorkoutExecutableStepDto | WorkoutRepeatStepDto)[];
  description?: string;
};

const workoutExecutableStepSchema = z.object({
  type: z.literal('step'),
  stepType: z
    .enum(['warmup', 'interval', 'recovery', 'cooldown', 'rest'])
    .describe('Kind of step within the workout'),
  durationSeconds: z.number().positive().describe('Step duration in seconds'),
  targetType: z
    .literal('hr_custom')
    .optional()
    .describe('Set to "hr_custom" to target a custom heart rate range'),
  hrMin: z.number().positive().optional().describe('Minimum heart rate in bpm for hr_custom'),
  hrMax: z.number().positive().optional().describe('Maximum heart rate in bpm for hr_custom'),
});

const workoutRepeatStepSchema = z.object({
  type: z.literal('repeat'),
  iterations: z.number().int().positive().describe('How many times the inner steps repeat'),
  steps: z.array(workoutExecutableStepSchema).min(1).describe('Steps executed on each iteration'),
});

export const createStructuredWorkoutSchema = z.object({
  workoutName: z.string().describe('Name for the workout (e.g. "VO2max 4x4")'),
  sportType: z
    .enum(['running', 'cardio'])
    .describe('Sport type of the workout: "running" or "cardio"'),
  steps: z
    .array(z.union([workoutExecutableStepSchema, workoutRepeatStepSchema]))
    .min(1)
    .describe('Ordered list of steps; repeat blocks contain their own nested steps'),
  description: z.string().optional().describe('Optional description for the workout'),
});

export type ScheduleWorkoutDto = {
  workoutId: number;
  date: string;
};

export const scheduleWorkoutSchema = z.object({
  workoutId: z.number().positive().describe('The workout ID to schedule'),
  date: dateString.describe('Date to schedule the workout in YYYY-MM-DD format'),
});

export type DeleteWorkoutDto = {
  workoutId: number;
};

export const deleteWorkoutSchema = z.object({
  workoutId: z.number().positive().describe('The workout ID to delete'),
});
