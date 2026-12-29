export type Role = 'ADULT' | 'PARENT' | 'CHILD';

export interface User {
  id: string;
  username: string;
  role: Role;
  displayName: string;
  avatarUrl?: string | null;
  statusText?: string | null;
}

export interface DeviceInfo {
  id: string;
  deviceName: string;
  platform: string;
}

export interface AuthResponse {
  user: User;
  device: DeviceInfo;
  tokens: { access: string; refresh: string; sessionId: string };
  recoveryKey?: string;
}

export interface ConversationSummary {
  id: string;
  type: 'DIRECT' | 'GROUP';
  title: string;
  avatarUrl?: string | null;
  members: { userId: string; username: string; displayName?: string; role: string; accountRole: Role }[];
  lastMessage: null | { id: string; body: string; senderId: string; senderName: string; createdAt: string; type: string };
  lastReadAt?: string | null;
  updatedAt: string;
}

export interface Message {
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  type: 'TEXT' | 'VOICE' | 'SYSTEM';
  body: string | null;
  createdAt: string;
  clientMessageId?: string | null;
  voice?: { url: string; durationMs?: number | null; mimeType?: string; sizeBytes?: number } | null;
}
