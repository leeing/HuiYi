export interface LoginRequest {
  username: string;
  password: string;
}

export interface RegisterRequest {
  username: string;
  password: string;
  signature?: string;
  avatar?: string;
}

export interface AuthResponse {
  message: string;
  user_id: string;
  avatar: string;
  signature: string;
}

export interface ProfileItem {
  user_id: string;
  username: string;
  avatar: string;
  signature: string;
}

export interface AppConfigResponse {
  single_user_mode: boolean;
  has_default_ai_key: boolean;
  default_user: ProfileItem | null;
}

export interface ProfileListResponse {
  profiles: ProfileItem[];
}

export interface TocItem {
  title: string;
  char_offset: number;
  level?: number;
}

export interface Book {
  id: string;
  title: string;
  author: string;
  progress: number;
  file_type?: string;
  file_size?: number;
  current_page?: number;
  last_read_at?: string | null;
  source_slug?: string | null;
}

export interface BooksResponse {
  books: Book[];
}

export interface BookContentResponse {
  title: string;
  author: string;
  content: string;
  file_type?: string;
  toc?: TocItem[];
  current_page?: number;
  progress?: number;
}

export interface UploadRequest {
  user_id: string;
  filename: string;
  content: string; // base64
  author?: string;
}

export interface UploadResponse {
  message: string;
  book_id: string;
}

export interface UserProfile {
  username: string;
  avatar: string;
  signature: string;
}

export interface UpdateUserProfileRequest {
  user_id: string;
  avatar?: string;
  signature?: string;
  username?: string;
}

export interface CurrentBookResponse {
  book_id: string | null;
  title?: string;
  author?: string;
}

export interface UpdateCurrentBookRequest {
  user_id: string;
  book_id: string;
  progress?: number;
  current_page?: number;
}

export interface UpdateCurrentBookResponse {
  success: boolean;
}

export interface ChatRequest {
  message: string;
  user_id?: string;
  book_context?: string;
  session_id?: string;
  book_id?: string;
  selected_text?: string;
}

export interface ChatResponse {
  response: string;
  session_id?: string;
  message_id?: string;
}

export interface ChatSession {
  id: string;
  user_id: string;
  book_id: string | null;
  book_title: string | null;
  title: string;
  message_count: number;
  created_at: string;
  updated_at: string;
}

export interface ChatSessionListResponse {
  sessions: ChatSession[];
}

export interface ChatMessage {
  id: string;
  role: string;
  content: string;
  selected_text: string | null;
  created_at: string;
}

export interface ChatMessageListResponse {
  session_id: string;
  title: string;
  book_id: string | null;
  messages: ChatMessage[];
}

export interface ProviderPreset {
  id: string;
  label: string;
  base_url: string;
  default_model: string;
  requires_api_key: boolean;
}

export interface PersonaPreset {
  id: string;
  label: string;
  description: string;
}

export interface LLMConfig {
  provider: string;
  base_url: string;
  api_key_masked: string;
  has_api_key: boolean;
  has_server_default_key: boolean;
  model: string;
  persona: string;
  custom_system_prompt: string;
  providers: ProviderPreset[];
  personas: PersonaPreset[];
}

export interface LLMConfigUpdateRequest {
  user_id: string;
  provider: string;
  base_url?: string;
  api_key?: string | null;
  model?: string;
  persona?: string;
  custom_system_prompt?: string;
}

export interface LLMTestRequest {
  user_id: string;
  provider?: string;
  base_url?: string;
  api_key?: string;
  model?: string;
}

export interface LLMTestResponse {
  ok: boolean;
  message: string;
  model: string;
  latency_ms: number;
}

export interface BookMetadataResponse {
  book_id: string;
  title: string;
  author: string;
  file_type: string;
  file_size: number;
  metadata?: Record<string, unknown>;
}

export interface BookUpdateRequest {
  title?: string;
  author?: string;
}

export type HighlightColor = "amber" | "sage" | "rose" | "indigo";

export interface Highlight {
  id: string;
  user_id: string;
  book_id: string;
  book_title: string;
  book_author: string;
  selected_text: string;
  note: string;
  color: HighlightColor | string;
  page_index: number;
  start_offset: number;
  end_offset: number;
  chapter_title: string;
  created_at: string;
  updated_at: string;
}

export interface HighlightListResponse {
  highlights: Highlight[];
}

export interface HighlightCreateRequest {
  user_id: string;
  book_id: string;
  selected_text: string;
  note?: string;
  color?: HighlightColor | string;
  page_index?: number;
  start_offset?: number;
  end_offset?: number;
  chapter_title?: string;
}

export interface HighlightUpdateRequest {
  note?: string;
  color?: HighlightColor | string;
}

export interface Bookmark {
  id: string;
  user_id: string;
  book_id: string;
  page_index: number;
  chapter_title: string;
  excerpt: string;
  created_at: string;
}

export interface BookmarkListResponse {
  bookmarks: Bookmark[];
}

export interface BookmarkCreateRequest {
  user_id: string;
  book_id: string;
  page_index: number;
  chapter_title?: string;
  excerpt?: string;
}

export interface PublicBookItem {
  slug: string;
  title: string;
  author: string;
  era: string;
  category: string;
  description: string;
  word_count: number;
  already_in_shelf: boolean;
  shelf_book_id: string | null;
}

export interface PublicLibraryResponse {
  books: PublicBookItem[];
  categories: string[];
}

export interface AddPublicBookRequest {
  user_id: string;
}

export interface AddPublicBookResponse {
  message: string;
  book_id: string;
  already_existed: boolean;
}

export interface ReadingActivityRequest {
  user_id: string;
  book_id: string;
  duration_seconds?: number;
  pages_read?: number;
  read_date?: string;
}

export interface ReadingActivityResponse {
  success: boolean;
  read_date: string;
  duration_seconds: number;
  pages_read: number;
}

export interface CalendarBookRef {
  book_id: string;
  title: string;
}

export interface CalendarDay {
  date: string;
  duration_seconds: number;
  pages_read: number;
  books: CalendarBookRef[];
}

export interface RecentBookRef {
  id: string;
  title: string;
  author: string;
  progress: number;
  last_read_at: string | null;
}

export interface ReadingStats {
  total_books: number;
  finished_books: number;
  reading_books: number;
  unread_books: number;
  total_highlights: number;
  total_chat_sessions: number;
  total_reading_seconds: number;
  total_reading_minutes: number;
  total_pages_read: number;
  current_streak_days: number;
  longest_streak_days: number;
  active_days: number;
  calendar: CalendarDay[];
  recent_books: RecentBookRef[];
}

export interface MessageResponse {
  message: string;
}
