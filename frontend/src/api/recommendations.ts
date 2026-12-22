import { authenticatedApiRequest } from "./authenticated";
import { DataResponse } from "./community";

export type RecommendationType =
  | "outfit_suggestion"
  | "item_suggestion"
  | "styling_advice"
  | "seasonal_rotation"
  | "occasion_based";

export type RecommendationStatus =
  | "generated"
  | "delivered"
  | "dismissed"
  | "saved";

export type FeedbackType = "like" | "dislike" | "neutral";

export interface RecommendationContext {
  occasion: string | null;
  weather_condition: string | null;
  temperature_celsius: number | null;
  preferred_style: string | null;
  excluded_item_ids: string[] | null;
  source_outfit_id: string | null;
}

export interface CanonicalRecommendation {
  id: string;
  user_id: string;
  recommendation_type: RecommendationType;
  generated_at: string;
  context: RecommendationContext;
  recommended_item_ids: string[];
  rationale: string | null;
  confidence_score: number | null;
  status: RecommendationStatus;
}

export interface GenerateRecommendationRequest {
  occasion?: string;
  weather_condition?: string;
  temperature_celsius?: number;
  preferred_style?: string;
  excluded_item_ids?: string[];
  source_outfit_id?: string;
}

export interface RecommendationFeedback {
  id: string;
  recommendation_id: string;
  user_id: string;
  feedback_type: FeedbackType;
  created_at: string;
}

export interface SubmitRecommendationFeedbackRequest {
  feedback_type: FeedbackType;
}

export async function generateRecommendation(
  request: GenerateRecommendationRequest,
) {
  return authenticatedApiRequest<DataResponse<CanonicalRecommendation>>(
    "/recommendations/generate",
    {
      method: "POST",
      body: request,
    },
  );
}

export async function submitRecommendationFeedback(
  recommendationId: string,
  request: SubmitRecommendationFeedbackRequest,
) {
  return authenticatedApiRequest<DataResponse<RecommendationFeedback>>(
    `/recommendations/${recommendationId}/feedback`,
    {
      method: "POST",
      body: request,
    },
  );
}
