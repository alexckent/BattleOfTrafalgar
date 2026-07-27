export type OrientationMode = 'north-up' | 'course-up' | 'compass-up' | 'free';

export const ORIENTATION_MODE_LABELS: Record<OrientationMode, string> = {
  'north-up': 'North Up',
  'course-up': 'Course Up',
  'compass-up': 'Compass Up',
  free: 'Free Rotation',
};

export type PermissionChoice = 'not-asked' | 'granted' | 'denied' | 'unavailable';
