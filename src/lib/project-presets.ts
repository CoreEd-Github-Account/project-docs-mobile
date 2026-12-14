import type { ProjectStatusStage, StageColor } from '@/lib/projects';

export const DEFAULT_STATUS_STAGES: ProjectStatusStage[] = [
  { id: 'inprogress', slug: 'inprogress', name: 'In Progress', label: 'In Progress', color: 'amber', description: 'Active work' },
  { id: 'completed', slug: 'completed', name: 'Completed', label: 'Completed', color: 'emerald', description: 'Finished' },
  { id: 'stopped', slug: 'stopped', name: 'Stopped', label: 'Stopped', color: 'rose', description: 'Blocked / Paused' },
];

export const STAGE_PRESETS: { id: string; name: string; stages: ProjectStatusStage[] }[] = [
  { id: 'standard', name: 'Standard (3)', stages: DEFAULT_STATUS_STAGES },
  { id: 'kanban', name: 'Kanban / Agile (4)', stages: [
    { id: 'todo', slug: 'todo', name: 'To Do', label: 'To Do', color: 'blue', description: 'Ready to start' },
    { id: 'inprogress', slug: 'inprogress', name: 'In Progress', label: 'In Progress', color: 'amber', description: 'Actively working' },
    { id: 'inreview', slug: 'inreview', name: 'In Review', label: 'In Review', color: 'purple', description: 'Under inspection' },
    { id: 'completed', slug: 'completed', name: 'Done', label: 'Done', color: 'emerald', description: 'Completed' },
  ] },
  { id: 'software', name: 'Software Dev (5)', stages: [
    { id: 'backlog', slug: 'backlog', name: 'Backlog', label: 'Backlog', color: 'indigo', description: 'Queued work' },
    { id: 'inprogress', slug: 'inprogress', name: 'In Progress', label: 'In Progress', color: 'blue', description: 'In development' },
    { id: 'testing', slug: 'testing', name: 'QA / Testing', label: 'QA / Testing', color: 'cyan', description: 'Verification & QA' },
    { id: 'completed', slug: 'completed', name: 'Deployed', label: 'Deployed', color: 'emerald', description: 'Shipped & live' },
    { id: 'stopped', slug: 'stopped', name: 'Blocked', label: 'Blocked', color: 'rose', description: 'Blocked / waiting' },
  ] },
  { id: 'simple', name: 'Simple (2)', stages: [
    { id: 'inprogress', slug: 'inprogress', name: 'Pending', label: 'Pending', color: 'amber', description: 'Work remaining' },
    { id: 'completed', slug: 'completed', name: 'Done', label: 'Done', color: 'emerald', description: 'Task completed' },
  ] },
];

export const QUICK_STAGE_SUGGESTIONS: { name: string; color: StageColor; description: string }[] = [
  { name: 'To Do', color: 'blue', description: 'Ready to start' },
  { name: 'In Progress', color: 'amber', description: 'Active work' },
  { name: 'In Review', color: 'purple', description: 'Under inspection' },
  { name: 'Testing', color: 'cyan', description: 'QA testing' },
  { name: 'Completed', color: 'emerald', description: 'Finished' },
  { name: 'Stopped', color: 'rose', description: 'Blocked / Paused' },
  { name: 'On Hold', color: 'orange', description: 'Temporarily paused' },
  { name: 'Backlog', color: 'indigo', description: 'Future queued' },
];

export const STAGE_COLORS: StageColor[] = ['amber', 'emerald', 'rose', 'blue', 'purple', 'cyan', 'indigo', 'orange', 'teal', 'slate'];
export const FOLDER_PRESETS = ['Frontend', 'Backend', 'API', 'Mobile', 'DevOps'];

export const STAGE_COLOR_VALUES: Record<StageColor, string> = {
  amber: '#F4CA82', emerald: '#65D6A5', rose: '#E0879A', blue: '#76A9FA',
  purple: '#C4A3F6', cyan: '#67D8E6', indigo: '#929BFA', orange: '#F5A06B',
  teal: '#58C8B3', slate: '#9DA9B9',
};
