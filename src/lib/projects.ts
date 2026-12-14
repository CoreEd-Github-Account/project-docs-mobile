export type ProjectViewTab = 'builder' | 'preview' | 'bulk_opener' | 'documents' | 'tasks';
export type ProjectView = ProjectViewTab;
export type ProjectPermission = 'owner' | 'read' | 'edit_no_delete' | 'full';
export type StageColor = 'amber' | 'emerald' | 'rose' | 'blue' | 'purple' | 'cyan' | 'indigo' | 'orange' | 'teal' | 'slate';
export type ProjectSection = { id: number; heading: string; content: string };
export type ProjectStatusStage = {
  id: string;
  name?: string;
  label?: string;
  slug?: string;
  color: StageColor;
  description?: string;
};

export type Project = {
  id: string;
  name: string;
  createdAt: number;
  userId?: string;
  isOwner?: boolean;
  currentUserPermission?: ProjectPermission;
  allowedViews?: ProjectViewTab[];
  sections: ProjectSection[];
  tasks?: string;
  taskFolders?: string[];
  statusStages?: ProjectStatusStage[];
};

export type TaskAttachment = {
  fileId: string;
  name: string;
  url: string;
  thumbnailUrl?: string;
  size?: number;
  filePath?: string;
  fileType?: 'image' | 'audio' | 'file';
  createdAt: number;
};

export type TaskVoiceNote = {
  fileId: string;
  name: string;
  url: string;
  size?: number;
  duration?: number;
  createdAt: number;
};

export type ProjectTask = {
  id: string;
  projectId: string;
  title: string;
  heading?: string;
  description: string;
  stage: string;
  folder: string;
  comments: string;
  startDate: string;
  endDate: string;
  createdAt: number;
  attachments: TaskAttachment[];
  voiceNote?: TaskVoiceNote | null;
  userId?: string;
};

export type ProjectTaskPreview = {
  title: string;
  description: string;
  stage: string;
  folder: string;
  notes: string[];
};

export type TaskChatMessage = {
  id: string;
  taskId: string;
  projectId: string;
  userId: string;
  username: string;
  fullName?: string;
  avatarUrl?: string;
  message: string;
  createdAt: string;
  attachment?: TaskAttachment;
};

const apiUrl = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '') ?? '';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function responseError(value: unknown, fallback: string) {
  return isRecord(value) && typeof value.error === 'string' ? value.error : fallback;
}

function ensureProjectsApiConfigured() {
  if (!/^https:\/\/[^\s]+$/i.test(apiUrl)) throw new Error('Projects are not connected yet.');
}

async function requestJson<T>(path: string, token: string, init: RequestInit, fallback: string): Promise<T> {
  ensureProjectsApiConfigured();
  const response = await fetch(`${apiUrl}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...init.headers,
    },
    credentials: 'omit',
    redirect: 'error',
  });
  const result: unknown = await response.json().catch(() => null);
  if (response.status === 401) throw new Error('Your session has expired. Sign in again to continue.');
  if (!response.ok) throw new Error(responseError(result, fallback));
  return result as T;
}

function isProjectTask(value: unknown): value is ProjectTask {
  if (!isRecord(value)) return false;
  return typeof value.id === 'string' && typeof value.projectId === 'string' &&
    typeof (value.heading ?? value.title) === 'string' && typeof value.stage === 'string' &&
    (value.description === undefined || typeof value.description === 'string') &&
    (value.comments === undefined || typeof value.comments === 'string') &&
    (value.folder === undefined || typeof value.folder === 'string') &&
    (value.attachments === undefined || Array.isArray(value.attachments));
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

export function canEditProject(project: Project) {
  return isProjectOwner(project) || project.currentUserPermission === 'full' || project.currentUserPermission === 'edit_no_delete';
}

export function canDeleteProject(project: Project) {
  return isProjectOwner(project) || project.currentUserPermission === 'full';
}

export function canViewProject(project: Project, view: ProjectViewTab) {
  return isProjectOwner(project) || project.allowedViews?.includes(view) === true;
}

export async function loadProjects(token: string, signal: AbortSignal): Promise<Project[]> {
  ensureProjectsApiConfigured();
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

  // Keep the full fetched record for safe round-tripping through the existing
  // project upsert API. Rendering remains permission-gated by canViewProject.
  return projects;
}

export async function saveProject(token: string, project: Project, signal?: AbortSignal): Promise<Project> {
  const result = await requestJson<{ success?: boolean; project?: unknown }>(
    '/api/projects', token, {
      method: 'POST',
      body: JSON.stringify(project),
      ...(signal ? { signal } : {}),
    }, 'Could not save this project. Please try again.',
  );
  if (!result.success || !isProject(result.project)) {
    throw new Error('The server returned an unexpected Projects response.');
  }
  return result.project;
}

export async function removeProject(token: string, id: string, signal?: AbortSignal): Promise<void> {
  const result = await requestJson<{ success?: boolean; id?: string }>(
    `/api/projects?id=${encodeURIComponent(id)}`, token, {
      method: 'DELETE',
      ...(signal ? { signal } : {}),
    }, 'Could not delete this project. Please try again.',
  );
  if (!result.success || result.id !== id) throw new Error('The server returned an unexpected Projects response.');
}

export async function loadProjectTasks(token: string, project: Project, signal?: AbortSignal): Promise<ProjectTask[]> {
  const result = await requestJson<unknown>(
    `/api/tasks?projectId=${encodeURIComponent(project.id)}`, token, {
      method: 'GET',
      ...(signal ? { signal } : {}),
    }, 'Could not load project tasks. Please try again.',
  );
  if (!Array.isArray(result) || !result.every(isProjectTask)) {
    throw new Error('The server returned an unexpected Tasks response.');
  }
  if (result.length) return result.map(normalizeTask);
  return getProjectTasks(project).cards.map((task, index) => ({
    id: `legacy-${project.id}-${index}`,
    projectId: project.id,
    title: task.title,
    heading: task.title,
    description: task.description,
    stage: task.stage,
    folder: task.folder,
    comments: task.notes.length ? JSON.stringify(task.notes.map((text, noteIndex) => ({
      id: `legacy-note-${index}-${noteIndex}`, text, createdAt: 0,
    }))) : '',
    startDate: '',
    endDate: '',
    createdAt: 0,
    attachments: [],
  }));
}

function normalizeTask(task: ProjectTask): ProjectTask {
  return {
    ...task,
    title: task.heading || task.title,
    heading: task.heading || task.title,
    description: task.description || '',
    comments: task.comments || '',
    folder: task.folder || '',
    startDate: task.startDate || '',
    endDate: task.endDate || '',
    createdAt: task.createdAt || Date.now(),
    attachments: task.attachments || [],
    voiceNote: task.voiceNote || null,
  };
}

export async function saveProjectTask(token: string, task: ProjectTask, mode: 'create' | 'edit', signal?: AbortSignal): Promise<ProjectTask> {
  const result = await requestJson<{ success?: boolean; task?: unknown }>(
    '/api/tasks', token, {
      method: mode === 'create' ? 'POST' : 'PUT',
      body: JSON.stringify({ ...task, title: task.heading || task.title }),
      ...(signal ? { signal } : {}),
    }, `Could not ${mode === 'create' ? 'create' : 'save'} this task. Please try again.`,
  );
  if (!result.success || !isProjectTask(result.task)) throw new Error('The server returned an unexpected Tasks response.');
  return normalizeTask(result.task);
}

export async function removeProjectTask(token: string, id: string, signal?: AbortSignal): Promise<void> {
  const result = await requestJson<{ success?: boolean; id?: string }>(
    `/api/tasks?id=${encodeURIComponent(id)}`, token, {
      method: 'DELETE',
      ...(signal ? { signal } : {}),
    }, 'Could not delete this task. Please try again.',
  );
  if (!result.success || result.id !== id) throw new Error('The server returned an unexpected Tasks response.');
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

export function getProjectTasks(project: Project): { cards: ProjectTaskPreview[]; text: string } {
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
