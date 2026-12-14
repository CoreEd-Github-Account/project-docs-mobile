import { fetch as expoFetch } from 'expo/fetch';
import { File } from 'expo-file-system';
import type { ProjectPermission, ProjectViewTab, TaskChatMessage, TaskAttachment } from '@/lib/projects';

export type ProjectDocumentType = 'markdown' | 'text' | 'image' | 'file';
export type ProjectDocumentFolder = { id: string; projectId: string; name: string; createdAt: string };
export type ProjectDocument = {
  id: string;
  projectId: string;
  userId: string;
  folderId?: string | null;
  name: string;
  fileType: ProjectDocumentType;
  mimeType?: string;
  fileExtension?: string;
  fileSize: number;
  fileUrl?: string;
  content?: string;
  description?: string;
  createdAt: string;
  updatedAt: string;
};
export type ProjectMember = {
  id: string;
  projectId: string;
  userId: string;
  permissionLevel: Exclude<ProjectPermission, 'owner'>;
  allowedViews?: ProjectViewTab[];
  createdAt?: string;
  userEmail?: string;
  userName?: string;
  fullName?: string;
  avatarUrl?: string;
  role?: 'owner' | 'member';
};
export type ProjectInvitation = {
  id: string;
  invitedUserName: string;
  invitedUserEmail?: string;
  projectId: string;
  permissionLevel: Exclude<ProjectPermission, 'owner'>;
  allowedViews?: ProjectViewTab[];
  status: string;
  expiresAt: string;
  createdAt: string;
  isPublic?: boolean;
};
export type ProjectMemberDetails = {
  project?: { id: string; name: string; isOwner: boolean; currentUserRole: string };
  owner?: ProjectMember | null;
  members: ProjectMember[];
  invitations: ProjectInvitation[];
};
export type PickedFile = { uri: string; name: string; mimeType?: string | null; size?: number | null };

const apiUrl = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '') ?? '';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function apiReady() {
  if (!/^https:\/\/[^\s]+$/i.test(apiUrl)) throw new Error('Projects are not connected yet.');
}

function errorText(value: unknown, fallback: string) {
  return isRecord(value) && typeof value.error === 'string' ? value.error : fallback;
}

async function requestJson<T>(path: string, token: string, init: RequestInit, fallback: string): Promise<T> {
  apiReady();
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  headers.set('Accept', 'application/json');
  if (init.body && typeof init.body === 'string') headers.set('Content-Type', 'application/json');
  const response = await fetch(`${apiUrl}${path}`, { ...init, headers, credentials: 'omit', redirect: 'error' });
  const result: unknown = await response.json().catch(() => null);
  if (response.status === 401) throw new Error('Your session has expired. Sign in again to continue.');
  if (!response.ok) throw new Error(errorText(result, fallback));
  return result as T;
}

function jsonPost(value: unknown): RequestInit {
  return { method: 'POST', body: JSON.stringify(value) };
}

function isDocument(value: unknown): value is ProjectDocument {
  return isRecord(value) && typeof value.id === 'string' && typeof value.projectId === 'string' &&
    typeof value.name === 'string' && typeof value.fileType === 'string' && typeof value.fileSize === 'number';
}

function isFolder(value: unknown): value is ProjectDocumentFolder {
  return isRecord(value) && typeof value.id === 'string' && typeof value.projectId === 'string' && typeof value.name === 'string';
}

export async function loadProjectDocuments(token: string, projectId: string, signal?: AbortSignal) {
  const result = await requestJson<{ documents?: unknown; folders?: unknown }>(
    `/api/projects/documents?projectId=${encodeURIComponent(projectId)}`, token,
    { method: 'GET', ...(signal ? { signal } : {}) }, 'Could not load project documents.',
  );
  if (!Array.isArray(result.documents) || !result.documents.every(isDocument) ||
      !Array.isArray(result.folders) || !result.folders.every(isFolder)) {
    throw new Error('The server returned an unexpected Documents response.');
  }
  return { documents: result.documents, folders: result.folders };
}

export async function createProjectFolder(token: string, projectId: string, name: string) {
  const result = await requestJson<{ folder?: unknown }>(
    '/api/projects/documents', token, jsonPost({ action: 'create_folder', projectId, name }), 'Could not create the folder.',
  );
  if (!isFolder(result.folder)) throw new Error('The server returned an unexpected Documents response.');
  return result.folder;
}

export async function createProjectTextDocument(token: string, data: Pick<ProjectDocument, 'projectId' | 'name' | 'content'> & { folderId?: string | null; description?: string }) {
  const result = await requestJson<{ document?: unknown }>(
    '/api/projects/documents', token, jsonPost({ action: 'create_txt', ...data }), 'Could not create the text document.',
  );
  if (!isDocument(result.document)) throw new Error('The server returned an unexpected Documents response.');
  return result.document;
}

export async function uploadProjectDocument(token: string, projectId: string, file: PickedFile, folderId?: string | null) {
  apiReady();
  const form = new FormData();
  form.append('file', new File(file.uri));
  form.append('projectId', projectId);
  if (folderId) form.append('folderId', folderId);
  const headers = new Headers({ Authorization: `Bearer ${token}`, Accept: 'application/json' });
  const response = await expoFetch(`${apiUrl}/api/projects/documents`, {
    method: 'POST', headers, body: form,
  });
  const result: unknown = await response.json().catch(() => null);
  if (response.status === 401) throw new Error('Your session has expired. Sign in again to upload documents.');
  if (!response.ok) throw new Error(errorText(result, 'Could not upload the document.'));
  if (!isRecord(result) || !isDocument(result.document)) throw new Error('The server returned an unexpected Documents response.');
  return result.document;
}

export async function updateProjectDocument(token: string, data: { id: string; projectId: string; name?: string; content?: string; description?: string; folderId?: string | null }) {
  const result = await requestJson<{ document?: unknown }>(
    '/api/projects/documents', token, { method: 'PUT', body: JSON.stringify(data) }, 'Could not update the document.',
  );
  if (!isDocument(result.document)) throw new Error('The server returned an unexpected Documents response.');
  return result.document;
}

export async function deleteProjectDocument(token: string, projectId: string, id: string) {
  const result = await requestJson<{ success?: boolean; id?: string }>(
    `/api/projects/documents?projectId=${encodeURIComponent(projectId)}&id=${encodeURIComponent(id)}`,
    token, { method: 'DELETE' }, 'Could not delete the document.',
  );
  if (!result.success) throw new Error('The server returned an unexpected Documents response.');
}

export async function deleteProjectDocumentFolder(token: string, projectId: string, folderId: string) {
  const result = await requestJson<{ success?: boolean; folderId?: string }>(
    `/api/projects/documents?projectId=${encodeURIComponent(projectId)}&folderId=${encodeURIComponent(folderId)}`,
    token, { method: 'DELETE' }, 'Could not delete the folder.',
  );
  if (!result.success) throw new Error('The server returned an unexpected Documents response.');
}

export async function loadBulkOpener(token: string, projectId: string) {
  const result = await requestJson<{ content?: unknown }>(
    `/api/projects/bulk-opener?projectId=${encodeURIComponent(projectId)}`, token,
    { method: 'GET' }, 'Could not load Bulk Opener content.',
  );
  if (typeof result.content !== 'string') throw new Error('The server returned an unexpected Bulk Opener response.');
  return result.content;
}

export async function saveBulkOpener(token: string, projectId: string, content: string) {
  const result = await requestJson<{ success?: boolean }>(
    '/api/projects/bulk-opener', token, jsonPost({ projectId, content }), 'Could not save Bulk Opener content.',
  );
  if (!result.success) throw new Error('The server returned an unexpected Bulk Opener response.');
}

export async function clearBulkOpener(token: string, projectId: string) {
  const result = await requestJson<{ success?: boolean }>(
    `/api/projects/bulk-opener?projectId=${encodeURIComponent(projectId)}`, token,
    { method: 'DELETE' }, 'Could not clear Bulk Opener content.',
  );
  if (!result.success) throw new Error('The server returned an unexpected Bulk Opener response.');
}

export async function loadProjectMembers(token: string, projectId: string): Promise<ProjectMemberDetails> {
  const result = await requestJson<unknown>(
    `/api/projects/members?projectId=${encodeURIComponent(projectId)}`, token,
    { method: 'GET' }, 'Could not load project members.',
  );
  if (!isRecord(result) || !Array.isArray(result.members) || !Array.isArray(result.invitations)) {
    throw new Error('The server returned an unexpected Members response.');
  }
  return result as ProjectMemberDetails;
}

export async function updateProjectMember(token: string, projectId: string, targetUserId: string, updates: { permissionLevel?: Exclude<ProjectPermission, 'owner'>; allowedViews?: ProjectViewTab[] }) {
  const result = await requestJson<{ success?: boolean }>(
    '/api/projects/members', token, { method: 'PATCH', body: JSON.stringify({ projectId, targetUserId, ...updates }) }, 'Could not update member access.',
  );
  if (!result.success) throw new Error('The server returned an unexpected Members response.');
}

export async function removeProjectMember(token: string, projectId: string, userId: string) {
  const result = await requestJson<{ success?: boolean }>(
    `/api/projects/members?projectId=${encodeURIComponent(projectId)}&userId=${encodeURIComponent(userId)}`,
    token, { method: 'DELETE' }, 'Could not remove the project member.',
  );
  if (!result.success) throw new Error('The server returned an unexpected Members response.');
}

export async function loadProjectInvitations(token: string, projectId: string): Promise<ProjectInvitation[]> {
  const result = await requestJson<{ invitations?: unknown }>(
    `/api/invitations?projectId=${encodeURIComponent(projectId)}`, token,
    { method: 'GET' }, 'Could not load invitations.',
  );
  if (!Array.isArray(result.invitations)) throw new Error('The server returned an unexpected Invitations response.');
  return result.invitations as ProjectInvitation[];
}

export async function createProjectInvitation(token: string, draft: {
  projectId: string; friendName: string; friendEmail?: string; permissionLevel: Exclude<ProjectPermission, 'owner'>;
  allowedViews: ProjectViewTab[]; isPublic?: boolean; expiresInDays?: number;
}) {
  const result = await requestJson<{ inviteUrl?: string; link?: string; invitation?: ProjectInvitation }>(
    '/api/invitations', token, jsonPost(draft), 'Could not create the invitation link.',
  );
  if (!result.inviteUrl && !result.link) throw new Error('The server returned an unexpected Invitations response.');
  return { url: result.inviteUrl || result.link || '', invitation: result.invitation };
}

export async function updateProjectInvitation(token: string, invitationId: string, updates: { permissionLevel?: Exclude<ProjectPermission, 'owner'>; allowedViews?: ProjectViewTab[] }) {
  const result = await requestJson<{ success?: boolean }>(
    '/api/invitations', token, { method: 'PATCH', body: JSON.stringify({ invitationId, ...updates }) }, 'Could not update the invitation.',
  );
  if (!result.success) throw new Error('The server returned an unexpected Invitations response.');
}

export async function createProjectShare(token: string, data: { projectId: string; projectName: string; content: string }) {
  const result = await requestJson<{ success?: boolean; shareId?: string; expiresAt?: string }>(
    '/api/share', token, jsonPost(data), 'Could not create the share link.',
  );
  if (!result.shareId) throw new Error('The server returned an unexpected Share response.');
  return { url: `${new URL(apiUrl).origin}/share/${result.shareId}`, expiresAt: result.expiresAt || '' };
}

export async function loadTaskChat(token: string, projectId: string, taskId: string, signal?: AbortSignal): Promise<TaskChatMessage[]> {
  const result = await requestJson<{ messages?: unknown }>(
    `/api/tasks/chat?taskId=${encodeURIComponent(taskId)}&projectId=${encodeURIComponent(projectId)}`, token,
    { method: 'GET', ...(signal ? { signal } : {}) }, 'Could not load task discussion.',
  );
  if (!Array.isArray(result.messages)) throw new Error('The server returned an unexpected Task Chat response.');
  return result.messages as TaskChatMessage[];
}

export async function sendTaskChatMessage(token: string, projectId: string, taskId: string, message: string) {
  const result = await requestJson<{ message?: unknown }>(
    '/api/tasks/chat', token, jsonPost({ projectId, taskId, message }), 'Could not send the message.',
  );
  if (!isRecord(result.message) || typeof result.message.id !== 'string') throw new Error('The server returned an unexpected Task Chat response.');
  return result.message as TaskChatMessage;
}

export async function uploadTaskAttachment(token: string, projectId: string, taskId: string, file: PickedFile) {
  apiReady();
  const form = new FormData();
  form.append('file', new File(file.uri));
  form.append('projectId', projectId);
  form.append('taskId', taskId);
  const response = await expoFetch(`${apiUrl}/api/tasks/upload`, {
    method: 'POST', headers: new Headers({ Authorization: `Bearer ${token}`, Accept: 'application/json' }), body: form,
  });
  const result: unknown = await response.json().catch(() => null);
  if (response.status === 401) throw new Error('Your session has expired. Sign in again to upload attachments.');
  if (!response.ok) throw new Error(errorText(result, 'Could not upload the attachment.'));
  if (!isRecord(result) || !isRecord(result.attachment) || typeof result.attachment.fileId !== 'string') {
    throw new Error('The server returned an unexpected attachment response.');
  }
  return result.attachment as unknown as TaskAttachment;
}

export async function deleteTaskAttachment(token: string, projectId: string, fileId: string) {
  const result = await requestJson<{ success?: boolean }>(
    `/api/tasks/upload?fileId=${encodeURIComponent(fileId)}&projectId=${encodeURIComponent(projectId)}`,
    token, { method: 'DELETE' }, 'Could not remove the attachment.',
  );
  if (!result.success) throw new Error('The server returned an unexpected attachment response.');
}

export async function createTaskAttachmentFromUri(token: string, projectId: string, taskId: string, uri: string, name: string, mimeType: string, size?: number) {
  return uploadTaskAttachment(token, projectId, taskId, { uri, name, mimeType, size });
}
