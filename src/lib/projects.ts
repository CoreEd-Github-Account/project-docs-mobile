export type ProjectView = 'preview' | 'tasks';

type ProjectSection = { heading: string; content: string };

export type Project = {
  id: string;
  name: string;
  isOwner?: boolean;
  currentUserPermission?: string;
  allowedViews?: string[];
  sections: ProjectSection[];
  tasks?: string;
  statusStages?: unknown[];
};

type ProjectTask = {
  title: string;
  description: string;
  stage: string;
  folder: string;
  notes: string[];
};

const apiUrl = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '') ?? '';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isProject(value: unknown): value is Project {
  return isRecord(value) && typeof value.id === 'string' && typeof value.name === 'string' &&
    (value.isOwner === undefined || typeof value.isOwner === 'boolean') &&
    (value.currentUserPermission === undefined || typeof value.currentUserPermission === 'string') &&
    (value.allowedViews === undefined || (Array.isArray(value.allowedViews) &&
      value.allowedViews.every(view => typeof view === 'string'))) &&
    Array.isArray(value.sections) && value.sections.every(section =>
      isRecord(section) && typeof section.heading === 'string' && typeof section.content === 'string') &&
    (value.statusStages === undefined || Array.isArray(value.statusStages)) &&
    (value.tasks === undefined || typeof value.tasks === 'string');
}

export function isProjectOwner(project: Project) {
  return project.isOwner === true || project.currentUserPermission === 'owner';
}

export function canViewProject(project: Project, view: ProjectView) {
  return isProjectOwner(project) || project.allowedViews?.includes(view) === true;
}

export async function loadProjects(token: string, signal: AbortSignal): Promise<Project[]> {
  if (!/^https:\/\/[^\s]+$/i.test(apiUrl)) throw new Error('Projects are not connected yet.');
  const response = await fetch(`${apiUrl}/api/projects`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    credentials: 'omit',
    redirect: 'error',
    signal,
  });
  if (response.status === 401) throw new Error('Your session has expired. Sign in again to view projects.');
  if (!response.ok) throw new Error('Could not load projects. Please try again.');

  const projects: unknown = await response.json();
  if (!Array.isArray(projects) || !projects.every(isProject)) {
    throw new Error('The server returned an unexpected Projects response.');
  }

  return projects.map(project => ({
    ...project,
    sections: canViewProject(project, 'preview') ? project.sections : [],
    tasks: canViewProject(project, 'tasks') ? project.tasks : undefined,
    statusStages: canViewProject(project, 'tasks') ? project.statusStages : undefined,
  }));
}

export function getProjectPreview(project: Project) {
  if (!canViewProject(project, 'preview')) return '';
  const divider = '--------------------------------------------------------------';
  const sections = project.sections.map(section => `${divider} ${section.heading}\n${section.content}\n`);
  return `${project.name}\n${sections.join('')}${divider}\n`;
}

export function getProjectTaskStatus(project: Project, stage: string) {
  const slug = stage.trim().toLowerCase();
  const saved = project.statusStages?.find(entry => isRecord(entry) &&
    [entry.slug, entry.id, entry.label, entry.name].some(value => typeof value === 'string' && value.toLowerCase() === slug));
  const label = isRecord(saved) && (typeof saved.label === 'string' || typeof saved.name === 'string')
    ? String(saved.label || saved.name).trim()
    : '';
  const defaultLabels: Record<string, string> = {
    inprogress: 'In Progress', completed: 'Completed', stopped: 'Stopped', pending: 'Pending', todo: 'To Do', 'to-do': 'To Do',
  };
  const name = label || defaultLabels[slug] || stage;
  const normalized = name.toLowerCase();
  const tone = ['to do', 'to-do', 'todo'].includes(normalized) ? 'todo'
    : ['completed', 'done'].includes(normalized) ? 'completed'
    : ['pending', 'stopped', 'blocked'].includes(normalized) ? 'pending'
    : normalized === 'in progress' ? 'inprogress' : 'neutral';
  return { name, tone } as const;
}

function commentText(value: unknown): string[] {
  if (typeof value === 'string') {
    const text = value.trim();
    if (!text) return [];
    if (text.startsWith('[')) {
      try {
        const parsed: unknown = JSON.parse(text);
        if (Array.isArray(parsed)) return commentText(parsed);
      } catch {
        // Keep an older plain-text comment as saved.
      }
    }
    return [text];
  }
  if (!Array.isArray(value)) return [];
  return value.flatMap(entry => {
    if (typeof entry === 'string') return commentText(entry);
    if (!isRecord(entry)) return [];
    const main = typeof entry.text === 'string' ? entry.text : entry.content;
    const replies = entry.subComments ?? entry.sub_comments ?? entry.replies;
    return [...commentText(main), ...commentText(replies)];
  });
}

export function getProjectTasks(project: Project): { cards: ProjectTask[]; text: string } {
  if (!canViewProject(project, 'tasks')) return { cards: [], text: '' };
  const text = project.tasks?.trim() ?? '';
  if (!text.startsWith('[')) return { cards: [], text };

  try {
    const data: unknown = JSON.parse(text);
    if (Array.isArray(data) && data.every(isRecord)) {
      const cards = data.map(item => ({
        title: String(item.heading || item.title || 'Untitled task'),
        description: typeof item.description === 'string' ? item.description : '',
        stage: typeof item.stage === 'string' && item.stage ? item.stage
          : item.completed === true ? 'completed' : item.stopped === true ? 'stopped' : 'inprogress',
        folder: typeof item.folder === 'string' ? item.folder : '',
        notes: commentText(item.comments),
      }));
      return { cards, text: '' };
    }
  } catch {
    // Legacy task notes are displayed as saved text.
  }
  return { cards: [], text };
}
