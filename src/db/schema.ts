import { relations } from 'drizzle-orm';
import { bigint, boolean, integer, pgTable, serial, text } from 'drizzle-orm/pg-core';

export const developerProfiles = pgTable('developer_profiles', {
  id: serial('id').primaryKey(),
  developerName: text('developer_name').notNull(),
  developerEmail: text('developer_email').notNull(),
  developerRole: text('developer_role').notNull(),
  developerBio: text('developer_bio').notNull(),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
});

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  name: text('name').notNull(),
  email: text('email'),
  role: text('role').notNull().default('user'),
  notes: text('notes').notNull().default(''),
  visitCount: integer('visit_count').notNull().default(1),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  lastActiveAt: bigint('last_active_at', { mode: 'number' }).notNull(),
});

export const userMemoryItems = pgTable('user_memory_items', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  factKey: text('fact_key').notNull(),
  factValue: text('fact_value').notNull(),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
});

export const conversations = pgTable('conversations', {
  id: text('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  mode: text('mode').notNull().default('qa'),
  title: text('title').notNull(),
  messagesJson: text('messages_json').notNull(),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
});

export const creations = pgTable('creations', {
  id: text('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  type: text('type').notNull(),
  title: text('title').notNull(),
  prompt: text('prompt').notNull(),
  dataUrl: text('data_url'),
  mimeType: text('mime_type'),
  code: text('code'),
  language: text('language'),
  filesJson: text('files_json'),
  lyrics: text('lyrics'),
  aspectRatio: text('aspect_ratio'),
  duration: text('duration'),
  resolution: text('resolution'),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
});

export const userPlugins = pgTable('user_plugins', {
  id: text('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  pluginId: text('plugin_id').notNull(),
  name: text('name').notNull(),
  description: text('description').notNull(),
  category: text('category').notNull(),
  kind: text('kind').notNull().default('builtin'),
  endpointUrl: text('endpoint_url'),
  promptTemplate: text('prompt_template'),
  enabled: boolean('enabled').notNull().default(true),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
});

export const enterpriseBots = pgTable('enterprise_bots', {
  id: text('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  companyName: text('company_name').notNull(),
  systemTone: text('system_tone').notNull(),
  welcomeMessage: text('welcome_message').notNull(),
  strictGrounding: boolean('strict_grounding').notNull().default(true),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
});

export const enterpriseDocs = pgTable('enterprise_docs', {
  id: text('id').primaryKey(),
  botId: text('bot_id')
    .references(() => enterpriseBots.id, { onDelete: 'cascade' })
    .notNull(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  mimeType: text('mime_type').notNull(),
  contentText: text('content_text').notNull(),
  charCount: integer('char_count').notNull().default(0),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
});

export const walletSubscriptions = pgTable('wallet_subscriptions', {
  id: text('id').primaryKey(),
  userUid: text('user_uid').notNull(),
  userEmail: text('user_email'),
  planTier: text('plan_tier').notNull().default('pro_monthly'),
  walletProvider: text('wallet_provider').notNull().default('orange_cash'),
  recipientNumber: text('recipient_number').notNull().default('01214899889'),
  senderNumber: text('sender_number').notNull(),
  transactionRef: text('transaction_ref').notNull(),
  amountEgp: integer('amount_egp').notNull(),
  status: text('status').notNull().default('pending_review'),
  notes: text('notes').notNull().default(''),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  activatedAt: bigint('activated_at', { mode: 'number' }),
  expiresAt: bigint('expires_at', { mode: 'number' }),
});

export const ragDocuments = pgTable('rag_documents', {
  id: text('id').primaryKey(),
  userUid: text('user_uid').notNull(),
  title: text('title').notNull(),
  sourceUrl: text('source_url'),
  publishedDate: text('published_date'),
  trustScore: integer('trust_score').notNull().default(80),
  chunkIndex: integer('chunk_index').notNull().default(0),
  contentText: text('content_text').notNull(),
  contentHash: text('content_hash').notNull(),
  keywordsJson: text('keywords_json').notNull().default('[]'),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
});

export const securityAuditLogs = pgTable('security_audit_logs', {
  id: serial('id').primaryKey(),
  eventType: text('event_type').notNull(),
  severity: text('severity').notNull().default('info'),
  actorUid: text('actor_uid'),
  route: text('route').notNull(),
  summary: text('summary').notNull(),
  metadataJson: text('metadata_json').notNull().default('{}'),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
});

export const benchmarkRuns = pgTable('benchmark_runs', {
  id: text('id').primaryKey(),
  versionLabel: text('version_label').notNull(),
  suiteType: text('suite_type').notNull().default('benchmark_100'),
  totalCases: integer('total_cases').notNull(),
  passedCases: integer('passed_cases').notNull(),
  accuracyPercent: integer('accuracy_percent').notNull(),
  hallucinationRate: integer('hallucination_rate').notNull(),
  avgLatencyMs: integer('avg_latency_ms').notNull(),
  resultsJson: text('results_json').notNull(),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
});

export const agentRuns = pgTable('agent_runs', {
  id: text('id').primaryKey(),
  userUid: text('user_uid').notNull(),
  repoFullName: text('repo_full_name').notNull(),
  baseBranch: text('base_branch').notNull(),
  isolatedBranch: text('isolated_branch').notNull(),
  permissionTier: text('permission_tier').notNull().default('branch_and_pr'),
  status: text('status').notNull().default('queued'),
  currentStep: integer('current_step').notNull().default(1),
  taskPrompt: text('task_prompt').notNull(),
  planJson: text('plan_json').notNull().default('{}'),
  analyzedFilesJson: text('analyzed_files_json').notNull().default('[]'),
  modifiedFilesJson: text('modified_files_json').notNull().default('[]'),
  testsPassed: integer('tests_passed').notNull().default(0),
  testsFailed: integer('tests_failed').notNull().default(0),
  securityFindingsJson: text('security_findings_json').notNull().default('[]'),
  qualityGatesJson: text('quality_gates_json').notNull().default('{}'),
  tokenCount: integer('token_count').notNull().default(0),
  estimatedCostUsd: text('estimated_cost_usd').notNull().default('0.0000'),
  prUrl: text('pr_url'),
  prNumber: integer('pr_number'),
  errorMessage: text('error_message'),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
});

export const agentRunLogs = pgTable('agent_run_logs', {
  id: serial('id').primaryKey(),
  runId: text('run_id')
    .references(() => agentRuns.id, { onDelete: 'cascade' })
    .notNull(),
  stepNumber: integer('step_number').notNull().default(1),
  phase: text('phase').notNull(),
  level: text('level').notNull().default('info'),
  message: text('message').notNull(),
  detailsJson: text('details_json').notNull().default('{}'),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
});

export const agentBackups = pgTable('agent_backups', {
  id: text('id').primaryKey(),
  runId: text('run_id')
    .references(() => agentRuns.id, { onDelete: 'cascade' })
    .notNull(),
  baseCommitSha: text('base_commit_sha').notNull(),
  filesSnapshotJson: text('files_snapshot_json').notNull(),
  restoredAt: bigint('restored_at', { mode: 'number' }),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
});

export const agentLessons = pgTable('agent_lessons', {
  id: text('id').primaryKey(),
  language: text('language').notNull().default('typescript'),
  framework: text('framework').notNull().default('general'),
  patternSummary: text('pattern_summary').notNull(),
  fixStrategy: text('fix_strategy').notNull(),
  successCount: integer('success_count').notNull().default(1),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  memoryItems: many(userMemoryItems),
  conversations: many(conversations),
  creations: many(creations),
  plugins: many(userPlugins),
  enterpriseBots: many(enterpriseBots),
}));

export const userMemoryItemsRelations = relations(userMemoryItems, ({ one }) => ({
  user: one(users, {
    fields: [userMemoryItems.userId],
    references: [users.id],
  }),
}));

export const conversationsRelations = relations(conversations, ({ one }) => ({
  user: one(users, {
    fields: [conversations.userId],
    references: [users.id],
  }),
}));

export const creationsRelations = relations(creations, ({ one }) => ({
  user: one(users, {
    fields: [creations.userId],
    references: [users.id],
  }),
}));

export const userPluginsRelations = relations(userPlugins, ({ one }) => ({
  user: one(users, {
    fields: [userPlugins.userId],
    references: [users.id],
  }),
}));

export const enterpriseBotsRelations = relations(enterpriseBots, ({ one, many }) => ({
  user: one(users, {
    fields: [enterpriseBots.userId],
    references: [users.id],
  }),
  docs: many(enterpriseDocs),
}));

export const enterpriseDocsRelations = relations(enterpriseDocs, ({ one }) => ({
  bot: one(enterpriseBots, {
    fields: [enterpriseDocs.botId],
    references: [enterpriseBots.id],
  }),
  user: one(users, {
    fields: [enterpriseDocs.userId],
    references: [users.id],
  }),
}));
