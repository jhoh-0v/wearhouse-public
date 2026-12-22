export type ApiErrorPayload = {
  error: {
    code: string;
    message: string;
  };
};

export type Gender = 'male' | 'female' | 'other' | 'prefer_not_to_say';

export type ProfileUpdateGender = Extract<Gender, 'male' | 'female'>;

export type AgeGroup = 'teen' | 'twenties' | 'thirties' | 'forties' | 'fifties_plus';

export type ClothingCategory =
  | 'top'
  | 'bottom'
  | 'outerwear'
  | 'dress'
  | 'shoes'
  | 'boots'
  | 'bag'
  | 'accessory';

export type Season = 'spring' | 'summer' | 'fall' | 'winter' | 'all_season';

export type RecommendationType =
  | 'outfit_suggestion'
  | 'item_suggestion'
  | 'styling_advice'
  | 'seasonal_rotation'
  | 'occasion_based';

export type RecommendationStatus = 'generated' | 'delivered' | 'dismissed' | 'saved';

export type FeedbackType = 'like' | 'dislike' | 'neutral';

export type PostVisibility = 'public' | 'private';

export type PostStatus = 'active' | 'archived' | 'deleted';

export type PostReportReason =
  | 'spam'
  | 'harassment'
  | 'inappropriate_content'
  | 'scam'
  | 'other';

export type MarketplaceCondition = 'new' | 'like_new' | 'good' | 'fair' | 'worn';

export type MarketplaceStatus = 'draft' | 'active' | 'reserved' | 'sold' | 'removed';

export type MediaType = 'image';

export type MediaStatus = 'active' | 'processing' | 'deleted' | 'failed';

export type DecimalAmount = string | number;

export type PaymentProvider = 'whpay';

export type OrderStatus = 'pending' | 'paid' | 'cancelled' | 'failed';

export type PaymentTransactionStatus = 'success' | 'failed' | 'refunded';

export type WalletLedgerDirection = 'credit' | 'debit';

export type DataResponse<T> = {
  data: T;
};

export type DeleteResponseData = {
  deleted: boolean;
  id: string;
};

export type DeleteUserResponseData = DeleteResponseData;

export type Pagination = {
  page: number;
  page_size: number;
  total_items: number;
  total_pages: number;
};

export type PaginatedResponse<T> = {
  items: T[];
  pagination: Pagination;
};

export type AuthUser = {
  id: string;
  email: string;
  username: string;
  display_name: string;
};

export type LoginResponseData = {
  access_token: string;
  refresh_token: string;
  user: AuthUser;
};

export type SignupRequest = {
  email: string;
  password: string;
  username: string;
  display_name: string;
};

export type SignupResponseData = {
  user: UserProfile;
};

export type RefreshResponseData = {
  access_token: string;
};

export type UserProfile = {
  id: string;
  email: string;
  username: string;
  display_name: string;
  profile_image_url: string | null;
  gender: Gender;
  age_group: AgeGroup;
  height_cm: number | null;
  weight_kg: number | null;
  virtual_balance: DecimalAmount;
  created_at: string;
  updated_at: string;
};

export type PublicUserProfile = {
  id: string;
  display_name: string;
  profile_image_url: string | null;
};

export type UserDashboard = {
  clothing_item_count: number;
  outfit_count: number;
  post_count: number;
  marketplace_item_count: number;
  received_like_count: number;
  preferred_brand: string | null;
  preferred_color: string | null;
  today_outfit_title: string | null;
};

export type UpdateUserProfileRequest = {
  display_name?: string;
  profile_image_url?: null;
  gender?: ProfileUpdateGender;
  age_group?: AgeGroup;
  height_cm?: number | null;
  weight_kg?: number | null;
};

export type ClothingItem = {
  id: string;
  user_id: string;
  title: string | null;
  image_url: string;
  category: ClothingCategory;
  color: string;
  material: string | null;
  pattern: string | null;
  season: Season;
  style_tags: string[];
  brand: string | null;
  created_at: string;
  updated_at: string;
};

export type CreateClothingItemRequest = {
  title?: string | null;
  image_url: string;
  category: ClothingCategory;
  color: string;
  material?: string | null;
  pattern?: string | null;
  season: Season;
  style_tags: string[];
  brand?: string | null;
};

export type UpdateClothingItemRequest = {
  title?: string | null;
  category?: ClothingCategory;
  color?: string;
  material?: string | null;
  pattern?: string | null;
  season?: Season;
  style_tags?: string[];
  brand?: string | null;
};

export type DeleteClothingItemResponse = {
  deleted: boolean;
  id: string;
};

export type Outfit = {
  id: string;
  user_id: string;
  name: string | null;
  description: string | null;
  clothing_item_ids: string[];
  preview_media_asset_id: string | null;
  created_at: string;
  updated_at: string;
};

export type CreateOutfitRequest = {
  name?: string | null;
  description?: string | null;
  clothing_item_ids: string[];
  preview_media_asset_id?: string | null;
};

export type RecommendationContext = {
  occasion: string | null;
  weather_condition: string | null;
  temperature_celsius: number | null;
  preferred_style: string | null;
  excluded_item_ids: string[] | null;
  source_outfit_id: string | null;
  source_post_id: string | null;
  source_marketplace_item_id: string | null;
};

export type Recommendation = {
  id: string;
  user_id: string;
  recommendation_type: RecommendationType;
  generated_at: string;
  context: RecommendationContext;
  recommended_item_ids: string[];
  rationale: string | null;
  confidence_score: number | null;
  status: RecommendationStatus;
};

export type RecommendationRequest = {
  occasion?: string | null;
  weather_condition?: string | null;
  temperature_celsius?: number | null;
  preferred_style?: string | null;
  excluded_item_ids?: string[] | null;
  source_outfit_id?: string | null;
  source_marketplace_item_id?: string | null;
};

export type RecommendationFromPostRequest = {
  source_post_id: string;
  occasion?: string | null;
  weather_condition?: string | null;
  temperature_celsius?: number | null;
  preferred_style?: string | null;
  excluded_item_ids?: string[] | null;
};

export type RecommendationFeedback = {
  id: string;
  recommendation_id: string;
  user_id: string;
  feedback_type: FeedbackType;
  created_at: string;
};

export type Post = {
  id: string;
  author_user_id: string;
  title: string | null;
  content: string;
  outfit_id: string | null;
  clothing_item_ids: string[] | null;
  media_asset_ids: string[] | null;
  hashtags: string[];
  visibility: PostVisibility;
  created_at: string;
  updated_at: string;
  status: PostStatus;
  comment_count: number;
  like_count: number;
  liked_by_me: boolean;
  bookmark_count: number;
  bookmarked_by_me: boolean;
};

export type CreatePostRequest = {
  title?: string | null;
  content: string;
  outfit_id?: string | null;
  clothing_item_ids?: string[] | null;
  media_asset_ids?: string[] | null;
  hashtags?: string[];
  visibility: PostVisibility;
};

export type UpdatePostRequest = {
  title?: string | null;
  content?: string;
  outfit_id?: string | null;
  clothing_item_ids?: string[] | null;
  media_asset_ids?: string[] | null;
  hashtags?: string[];
  visibility?: PostVisibility;
  status?: PostStatus;
};

export type PostLikeResponseData = {
  post_id: string;
  like_count: number;
  liked_by_me: boolean;
};

export type PostBookmarkResponseData = {
  post_id: string;
  bookmark_count: number;
  bookmarked_by_me: boolean;
};

export type PostHideResponseData = {
  post_id: string;
  hidden_by_me: boolean;
};

export type UserBlockResponseData = {
  blocked_user_id: string;
  blocked: boolean;
};

export type CreatePostReportRequest = {
  reason: PostReportReason;
  detail?: string | null;
};

export type PostReport = {
  id: string;
  post_id: string;
  reporter_user_id: string;
  reason: PostReportReason;
  detail: string | null;
  created_at: string;
};

export type UpdateCommentRequest = {
  content_text: string;
};

export type Comment = {
  id: string;
  post_id: string;
  user_id: string;
  content_text: string;
  created_at: string;
};

export type CreateCommentRequest = {
  content_text: string;
};

export type MarketplaceItem = {
  id: string;
  seller_user_id: string;
  clothing_item_id: string;
  title: string;
  description: string | null;
  price: number;
  currency: string;
  condition: MarketplaceCondition;
  status: MarketplaceStatus;
  created_at: string;
  updated_at: string;
  category: ClothingCategory | null;
  image_url: string | null;
};

export type CreateMarketplaceItemRequest = {
  clothing_item_id: string;
  title: string;
  description?: string | null;
  price: number;
  currency: string;
  condition: MarketplaceCondition;
};

export type UpdateMarketplaceItemRequest = {
  title?: string;
  description?: string | null;
  price?: number;
  condition?: MarketplaceCondition;
  status?: MarketplaceStatus;
};

export type DeleteMarketplaceItemResponse = {
  deleted: boolean;
  id: string;
};

export type Order = {
  id: string;
  item_id: string;
  buyer_id: string;
  seller_id: string;
  total_amount: DecimalAmount;
  status: OrderStatus;
  created_at: string;
  updated_at: string;
};

export type PaymentSession = {
  merchant_uid: string;
  pg_provider: PaymentProvider;
  amount: DecimalAmount;
  currency: string;
  item_name: string;
};

export type PaymentTransaction = {
  id: string;
  order_id: string;
  imp_uid: string;
  merchant_uid: string;
  pg_provider: PaymentProvider;
  amount: DecimalAmount;
  status: PaymentTransactionStatus;
  created_at: string;
};

export type WalletLedgerEntry = {
  id: string;
  user_id: string;
  event_type: string;
  direction: WalletLedgerDirection;
  amount: DecimalAmount;
  balance_before: DecimalAmount;
  balance_after: DecimalAmount;
  order_id: string | null;
  created_at: string;
};

export type CreatePaymentOrderRequest = {
  item_id: string;
  pg_provider: PaymentProvider;
};

export type CreatePaymentOrderResponseData = {
  order: Order;
  payment_session: PaymentSession;
};

export type VerifyPaymentRequest = {
  order_id: string;
  imp_uid: string;
  merchant_uid: string;
  pg_provider: PaymentProvider;
  payment_pin: string;
};

export type VerifyPaymentResponseData = {
  order: Order;
  payment_transaction: PaymentTransaction;
};

export type CancelPaymentRequest = {
  order_id: string;
  reason?: string;
};

export type CancelPaymentResponseData = {
  order: Order;
};

export type RechargeWalletRequest = {
  amount: DecimalAmount;
};

export type RechargeWalletResponseData = {
  virtual_balance: DecimalAmount;
};

export type SetPaymentPinRequest = {
  current_payment_pin?: string;
  payment_pin: string;
};

export type PaymentPinStatusResponseData = {
  configured: boolean;
};

export type ChatRoom = {
  id: string;
  marketplace_item_id: string;
  buyer_id: string;
  seller_id: string;
  created_at: string;
  updated_at: string;
};

export type CreateChatRoomRequest = {
  marketplace_item_id: string;
};

export type Message = {
  id: string;
  chat_room_id: string;
  sender_id: string;
  content: string;
  created_at: string;
};

export type CreateMessageRequest = {
  chat_room_id: string;
  content: string;
};

export type MediaAsset = {
  id: string;
  owner_user_id: string;
  media_type: MediaType;
  storage_url: string;
  mime_type: string;
  width: number | null;
  height: number | null;
  created_at: string;
  status: MediaStatus;
};

export type UploadImageAsset = {
  uri: string;
  fileName: string;
  mimeType: string;
  file?: File | null;
};

export type UploadClothingItemRequest = {
  image: UploadImageAsset;
  title?: string | null;
  category?: ClothingCategory | null;
  season?: Season | null;
};

export type UploadMarketplaceItemRequest = {
  image: UploadImageAsset;
  title: string;
  description?: string | null;
  price: number;
  currency: string;
  condition: MarketplaceCondition;
  category?: ClothingCategory | null;
  season?: Season | null;
};

export type UploadMediaAssetRequest = {
  file: UploadImageAsset;
  media_type: MediaType;
};

export type MediaListParams = {
  page?: number;
  page_size?: number;
  status?: MediaStatus;
  media_type?: MediaType;
};

export type VirtualTryOnPreviewRequest = {
  clothing_item_ids?: string[] | null;
  marketplace_item_id?: string | null;
  source_outfit_id?: string | null;
};

export type WeatherCurrentResponseData = {
  location_label: string;
  weather_condition: string;
  temperature_celsius: number;
  provider: string;
};

export type WeatherLocationData = {
  id: string;
  label: string;
  latitude: number;
  longitude: number;
  country: string | null;
};

export type WeatherLocationSearchResponseData = {
  locations: WeatherLocationData[];
};
