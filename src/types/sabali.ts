export type LeadStatus =
  | 'new'
  | 'active'
  | 'interested'
  | 'qualified'
  | 'negotiating'
  | 'booked'
  | 'lost';

export type MessageDirection = 'in' | 'out';
export type MessageSender = 'customer' | 'ai' | 'human';
export type MessageType = 'text' | 'audio' | 'image' | 'document';
export type MessageStatus =
  | 'received'
  | 'sent'
  | 'delivered'
  | 'read'
  | 'failed'
  | 'simulated';

export type LanguageCode = 'en' | 'hi' | 'hinglish';
export type UserRole = 'admin' | 'sales';

export interface BusinessProfile {
  bandName: string;
  about: string;
  baseCity: string;
  yearsOfExperience: string;
  performancesCompleted: string;
  establishedYear: string;
  recognition: string;
  genres: string[];
  eventTypes: string[];
  bandSizes: string[];
  contactPhone: string;
  contactEmail: string;
  website: string;
  instagram: string;
  youtube: string;
  otherLinks: string;
  updatedAt: string;
}

export interface PackageItem {
  id: string;
  name: string;
  configuration: string; // e.g., "6-piece", "7-piece", "Acoustic Duo"
  price: number | null; // INR, null if awaiting confirmation
  currency: string;
  durationMinutes: number;
  artistCount: number;
  inclusions: string;
  exclusions: string;
  technicalRequirements: string;
  additionalCharges: string;
  available: boolean;
  approved: boolean; // AI ONLY quotes packages where approved === true AND price !== null
  updatedAt: string;
}

export type MediaCategory =
  | 'performance_video'
  | 'youtube'
  | 'drive'
  | 'instagram'
  | 'artist_profile'
  | 'event_photo'
  | 'promo_video'
  | 'intro_video';

export interface MediaAsset {
  id: string;
  title: string;
  category: MediaCategory;
  url: string;
  description: string;
  keywords: string[];
  eventTypes: string[];
  thumbnailUrl?: string;
  active: boolean;
  createdAt: string;
}

export interface AIPersonality {
  assistantName: string;
  personality: string;
  tone: string;
  languagePolicy: string;
  greeting: string;
  customInstructions: string;
  updatedAt: string;
}

export interface BlackoutDate {
  id: string;
  date: string; // YYYY-MM-DD
  reason: string;
}

export interface CalendarSettings {
  selectedCalendarId: string;
  selectedCalendarName: string;
  timezone: string;
  defaultDurationMinutes: number;
  bufferBeforeMinutes: number;
  bufferAfterMinutes: number;
  travelSetupMinutes: number;
  maxPerformancesPerDay: number;
  slotHours: string[]; // e.g., ["18:00-21:00", "21:30-23:30"]
  blackoutDates: BlackoutDate[];
  verified: boolean;
  lastVerifiedAt: string | null;
  hasServerCredentials?: boolean;
  serverCredentialType?: 'service_account' | 'refresh_token' | null;
}

export interface CalendarEventSummary {
  id: string;
  summary: string;
  start: string;
  end: string;
  location?: string;
  status?: string;
}

export interface AvailabilityCheckResult {
  date: string;
  city?: string;
  status:
    | 'available'
    | 'partial'
    | 'unavailable'
    | 'blackout'
    | 'calendar_not_connected';
  message: string;
  conflictingEvents: CalendarEventSummary[];
  availableSlots: string[];
  source: 'google_calendar' | 'blackout_rule' | 'unverified';
}

export interface FollowUpStep {
  id: string;
  stepNumber: number;
  name: string;
  delayHours: number;
  message: string;
  templateName: string;
  condition:
    | 'portfolio_sent_no_reply'
    | 'no_reply_after_previous'
    | 'quote_sent_no_reply'
    | 'final_checkin';
  active: boolean;
}

export interface FollowUpConfig {
  enabled: boolean;
  maxAttempts: number;
  respect24HourWindow: boolean;
  stopOnReply: boolean;
  stopOnOptOut: boolean;
  stopOnHumanTakeover: boolean;
  steps: FollowUpStep[];
  updatedAt: string;
}

export interface WhatsAppPublicConfig {
  businessPhoneNumber: string;
  metaBusinessAccountId: string;
  whatsappBusinessAccountId: string;
  phoneNumberId: string;
  hasAccessToken: boolean;
  hasAppSecret: boolean;
  hasVerifyToken: boolean;
  verifyTokenHint: string;
  coexistenceMode: boolean;
  verified: boolean;
  verifiedName: string | null;
  qualityRating: string | null;
  aiActive: boolean;
  lastVerifiedAt: string | null;
  lastError: string | null;
  lastTestSentAt: string | null;
  webhookUrl: string;
}

export interface SheetSyncState {
  spreadsheetId: string | null;
  spreadsheetUrl: string | null;
  spreadsheetTitle: string | null;
  lastSyncedAt: string | null;
  lastSyncDirection: 'push' | 'pull' | null;
  lastSyncError: string | null;
  autoSyncEnabled: boolean;
}

export interface TeamMember {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  active: boolean;
  createdAt: string;
}

export interface Lead {
  id: string;
  name: string;
  phone: string;
  eventType: string;
  eventDate: string; // YYYY-MM-DD or freeform
  city: string;
  venue: string;
  audienceSize: string;
  duration: string;
  requiredBandConfig: string;
  budget: string;
  specialRequirements: string;
  requiredPackageId: string | null;
  status: LeadStatus;
  assignedTo: string;
  internalNotes: string;
  language: LanguageCode;
  aiPaused: boolean;
  optOut: boolean;
  escalationFlag: string | null;
  portfolioSentIds: string[];
  followUpCount: number;
  nextFollowUpAt: string | null;
  lastCustomerMessageAt: string | null;
  lastConversationAt: string;
  lastMessagePreview: string;
  source: 'whatsapp' | 'simulator' | 'manual';
  createdAt: string;
  updatedAt: string;
}

export interface ConversationMessage {
  id: string;
  waMessageId: string;
  leadId: string;
  phone: string;
  direction: MessageDirection;
  sender: MessageSender;
  type: MessageType;
  text: string;
  mediaUrl?: string;
  transcript?: string;
  sharedMediaIds?: string[];
  status: MessageStatus;
  simulated: boolean;
  escalationReason?: string | null;
  availabilitySnapshot?: AvailabilityCheckResult | null;
  createdAt: string;
}

export interface WebhookLog {
  id: string;
  eventType:
    | 'webhook_verify'
    | 'incoming_message'
    | 'outgoing_message'
    | 'status_update'
    | 'duplicate_skipped'
    | 'ai_reply'
    | 'human_reply'
    | 'calendar_check'
    | 'escalation'
    | 'followup_evaluated'
    | 'sheet_sync'
    | 'error'
    | 'simulator';
  phone?: string;
  summary: string;
  status: 'ok' | 'warning' | 'error';
  detail?: string;
  createdAt: string;
}

export interface SetupStepStatus {
  id: string;
  stepNumber: number;
  title: string;
  description: string;
  status: 'completed' | 'pending' | 'failed';
  detail: string;
  targetSection: string;
}

export interface DailyMetric {
  date: string;
  inquiries: number;
  qualified: number;
  booked: number;
}

export interface MonthlyMetric {
  month: string;
  inquiries: number;
  qualified: number;
  booked: number;
}

export interface DashboardStats {
  totalInquiries: number;
  newLeads: number;
  activeConversations: number;
  qualifiedLeads: number;
  bookingsConfirmed: number;
  followUpsPending: number;
  conversionRate: number;
  humanTakeoverCount: number;
  dailyStats: DailyMetric[];
  monthlyStats: MonthlyMetric[];
}

export interface LeadAlert {
  id: string;
  clientId: string;
  leadId: string;
  leadName: string;
  phone: string;
  reason: string;
  summary: string;
  resolved: boolean;
  resolvedBy: string | null;
  resolvedAt: string | null;
  createdAt: string;
}

export interface AlertSettings {
  webhookUrl: string;
  enabled: boolean;
  notifyOnEscalation: boolean;
  notifyOnHumanTakeover: boolean;
  notifyOnOptOut: boolean;
}

export interface ClientSummary {
  id: string;
  name: string;
  industry: string;
  baseCity: string;
  createdAt: string;
  isDefault?: boolean;
  leadCount?: number;
  aiActive?: boolean;
  whatsappVerified?: boolean;
  unresolvedAlerts?: number;
}

export interface BootstrapResponse {
  client: ClientSummary;
  clients: ClientSummary[];
  isPlatformAdmin: boolean;
  currentUser: {
    uid: string;
    email: string;
    name: string;
    role: UserRole;
  };
  businessProfile: BusinessProfile;
  packages: PackageItem[];
  media: MediaAsset[];
  aiPersonality: AIPersonality;
  calendarSettings: CalendarSettings;
  followUpConfig: FollowUpConfig;
  whatsappConfig: WhatsAppPublicConfig;
  sheetSync: SheetSyncState;
  team: TeamMember[];
  leads: Lead[];
  alerts: LeadAlert[];
  alertSettings: AlertSettings;
  stats: DashboardStats;
  setupSteps: SetupStepStatus[];
  logs: WebhookLog[];
  geminiConfigured: boolean;
}

export interface SimulatorResult {
  lead: Lead;
  customerMessage: ConversationMessage;
  aiMessage: ConversationMessage | null;
  skippedReason: string | null;
  duplicateBlocked: boolean;
  extractedFields: Record<string, string | boolean | null>;
  availabilityCheck: AvailabilityCheckResult | null;
  selectedMedia: MediaAsset[];
  escalationReason: string | null;
  detectedLanguage: LanguageCode | null;
  windowWarning: string | null;
}

export type DashboardSection =
  | 'overview'
  | 'inbox'
  | 'leads'
  | 'simulator'
  | 'business'
  | 'packages'
  | 'media'
  | 'personality'
  | 'followups'
  | 'whatsapp'
  | 'calendar'
  | 'sheets'
  | 'wizard';
