export type WorkspaceId =
  | 'chat'
  | 'ui'
  | 'debugger'
  | 'plagiarism'
  | 'performance'
  | 'qa'
  | 'focus'
  | 'tutorial'
  | 'advisor'
  | 'viral'
  | 'mindmap'
  | 'sandbox'
  | 'plugins'
  | 'enterprise'
  | 'github'
  | 'code'
  | 'compare'
  | 'images'
  | 'videos'
  | 'audio'
  | 'knowledge'
  | 'rag'
  | 'engineering'
  | 'ha'
  | 'agent'
  | 'browser'
  | 'gallery'
  | 'database';

export interface BillingPlan {
  id: 'pro_monthly' | 'pro_quarterly' | 'pro_yearly';
  label: string;
  amountEgp: number;
  durationDays: number;
}

export interface WalletSubscriptionItem {
  id: string;
  userUid: string;
  userEmail?: string;
  planTier: 'pro_monthly' | 'pro_quarterly' | 'pro_yearly';
  amountEgp: number;
  senderNumber: string;
  recipientNumber: string;
  transactionRef: string;
  status: 'pending' | 'active' | 'rejected';
  notes?: string;
  createdAt: number;
  activatedAt?: number;
  expiresAt?: number;
}

export interface BillingStatusSnapshot {
  isPro: boolean;
  isDeveloper: boolean;
  orangeCashNumber: string;
  plans: BillingPlan[];
  subscriptions: WalletSubscriptionItem[];
}

export type ThemeMode = 'dark' | 'light' | 'auto';
export type ThemeAccent = 'cobalt' | 'emerald' | 'violet' | 'amber' | 'rose';

export interface ThemeSettings {
  mode: ThemeMode;
  accent: ThemeAccent;
}

export type PersonaId =
  | 'general'
  | 'ai_expert'
  | 'architect'
  | 'analyst'
  | 'tutor';

export type ThinkingDepth = 'auto' | 'low' | 'medium' | 'high' | 'xhigh';

export interface MediaAttachment {
  id: string;
  name: string;
  mimeType: string;
  data: string; // base64 without data-url prefix
  previewUrl: string;
  textContent?: string;
}

export interface GroundingSource {
  title: string;
  uri: string;
}

export interface AppFileItem {
  path: string;
  language: string;
  content: string;
}

export interface BuiltAppProject {
  appName: string;
  summary: string;
  entryHtml: string;
  files: AppFileItem[];
  suggestions?: string[];
}

export interface GeneratedMediaMeta {
  creationId: string;
  type: 'image' | 'video' | 'audio' | 'app';
  title: string;
  mimeType: string;
  aspectRatio?: string;
  durationSeconds?: number;
  hasAudio?: boolean;
  suggestions?: string[];
  lyrics?: string;
  svgDataUrl?: string;
  inlineDataUrl?: string; // transient memory fallback before IndexedDB refresh
  builtApp?: BuiltAppProject;
}

export type ChatWorkMode = 'plan' | 'build';

export interface ChatFollowUpSuggestion {
  id: string;
  kind: 'upgrade' | 'improve' | 'fix' | 'deepen';
  title: string;
  prompt: string;
  recommendedMode?: ChatWorkMode;
}

export interface QueuedChatMessage {
  id: string;
  conversationId?: string;
  text: string;
  workMode: ChatWorkMode;
  attachments: MediaAttachment[];
  forceWebSearch: boolean;
  status?: 'pending' | 'processing';
  attempts?: number;
  lastError?: string;
  orderIndex?: number;
  createdAt: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  thoughts?: string;
  statusLabel?: string;
  workMode?: ChatWorkMode;
  attachments?: MediaAttachment[];
  sources?: GroundingSource[];
  followUpSuggestions?: ChatFollowUpSuggestion[];
  generatedMedia?: GeneratedMediaMeta;
  browserTaskMeta?: {
    sessionId?: string;
    url: string;
    title: string;
    description?: string;
    screenshotBase64?: string;
    extractedResult?: string;
    links?: Array<{ text: string; href: string }>;
    bugsFound?: string[];
    sourceMode?: 'browse' | 'pilot';
  };
  githubAgentMeta?: {
    repoFullName?: string;
    runId?: string;
    prUrl?: string;
    taskSeed: string;
    statusLabel?: string;
  };
  createdAt: number;
  error?: boolean;
}

export interface Conversation {
  id: string;
  userId?: string;
  mode: 'qa' | 'code';
  workMode?: ChatWorkMode;
  title: string;
  messages: ChatMessage[];
  updatedAt: number;
}

export interface SavedCreation {
  id: string;
  userId?: string;
  type: 'image' | 'video' | 'code' | 'audio' | 'app';
  title: string;
  prompt: string;
  dataUrl?: string;
  mimeType?: string;
  code?: string;
  language?: string;
  files?: AppFileItem[];
  lyrics?: string;
  aspectRatio?: string;
  duration?: string;
  resolution?: string;
  interactionId?: string;
  createdAt: number;
}

export interface InstalledPlugin {
  id: string;
  pluginId: string;
  name: string;
  description: string;
  category: string;
  kind: 'builtin' | 'custom_prompt' | 'webhook';
  endpointUrl?: string;
  promptTemplate?: string;
  enabled: boolean;
  createdAt: number;
}

export interface EnterpriseDoc {
  id: string;
  botId: string;
  title: string;
  mimeType: string;
  contentText: string;
  charCount: number;
  createdAt: number;
}

export interface EnterpriseBot {
  id: string;
  name: string;
  companyName: string;
  systemTone: string;
  welcomeMessage: string;
  strictGrounding: boolean;
  docs: EnterpriseDoc[];
  createdAt: number;
  updatedAt: number;
}

export interface UserMemoryItem {
  id: string;
  key: string;
  value: string;
  updatedAt: number;
}

export interface UserRecord {
  id: string;
  name: string;
  role: 'developer' | 'user';
  email?: string;
  notes?: string;
  memoryItems: UserMemoryItem[];
  visitCount: number;
  createdAt: number;
  lastActiveAt: number;
}

export interface DeveloperProfile {
  developerName: string;
  developerEmail: string;
  developerRole: string;
  developerBio: string;
  updatedAt: number;
}

export interface DatabaseSnapshot {
  developerProfile: DeveloperProfile;
  users: UserRecord[];
  conversations: Array<Conversation & { messageCount: number }>;
  creations: SavedCreation[];
}
