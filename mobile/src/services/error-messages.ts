import { ApiError } from './api';

export function getApiErrorMessage(error: unknown, fallbackMessage: string) {
  if (error instanceof ApiError) {
    switch (error.code) {
      case 'INVALID_REQUEST':
        return '입력 내용을 다시 확인해 주세요.';
      case 'RESOURCE_NOT_FOUND':
        return '요청한 정보를 찾을 수 없어요.';
      case 'RATE_LIMIT_EXCEEDED':
        return '요청이 많아요. 잠시 후 다시 시도해 주세요.';
      case 'INTERNAL_SERVER_ERROR':
        return '잠시 문제가 생겼어요. 다시 시도해 주세요.';
      case 'AUTH_UNAUTHORIZED':
      case 'AUTH_TOKEN_INVALID':
      case 'AUTH_TOKEN_EXPIRED':
        return '로그인이 만료됐어요. 다시 로그인해 주세요.';
      case 'AUTH_INVALID_CREDENTIALS':
        return '이메일 또는 비밀번호가 올바르지 않아요.';
      case 'AUTH_REFRESH_TOKEN_INVALID':
        return '로그인이 만료됐어요. 다시 로그인해 주세요.';
      case 'USER_NOT_FOUND':
        return '사용자를 찾을 수 없어요.';
      case 'USER_EMAIL_ALREADY_EXISTS':
        return '이미 가입된 이메일이에요.';
      case 'USER_USERNAME_ALREADY_EXISTS':
        return '이미 사용 중인 아이디예요.';
      case 'USER_PROFILE_UPDATE_FORBIDDEN':
        return '수정할 수 없는 프로필 정보예요.';
      case 'CLOTHING_ITEM_NOT_FOUND':
        return '옷장 속 옷을 찾을 수 없어요.';
      case 'CLOTHING_ITEM_ACCESS_DENIED':
        return '내 옷장에 있는 옷만 사용할 수 있어요.';
      case 'CLOTHING_ITEM_IN_USE':
        return '연결된 항목을 먼저 해제해 주세요.';
      case 'CLOTHING_ITEM_INVALID_METADATA':
        return '옷 정보가 올바르지 않아요.';
      case 'CLOSET_LIMIT_REACHED':
        return '더 이상 옷을 추가할 수 없어요.';
      case 'OUTFIT_NOT_FOUND':
        return '코디를 찾을 수 없어요.';
      case 'OUTFIT_ACCESS_DENIED':
        return '이 코디에 접근할 권한이 없어요.';
      case 'OUTFIT_INVALID_ITEM_REFERENCE':
        return '코디에 사용할 수 없는 옷이 포함되어 있어요.';
      case 'OUTFIT_IN_USE':
        return '연결된 항목을 먼저 해제해 주세요.';
      case 'RECOMMENDATION_NOT_FOUND':
        return '추천 결과를 찾을 수 없어요.';
      case 'RECOMMENDATION_GENERATION_FAILED':
        return '추천을 만들지 못했어요.';
      case 'RECOMMENDATION_INVALID_CONTEXT':
        return '추천 조건이 올바르지 않아요.';
      case 'RECOMMENDATION_ITEM_REFERENCE_INVALID':
        return '추천할 수 없는 옷이 포함되어 있어요.';
      case 'POST_NOT_FOUND':
        return '게시글을 찾을 수 없어요.';
      case 'POST_ACCESS_DENIED':
        return '이 게시글을 볼 권한이 없어요.';
      case 'POST_UPDATE_FORBIDDEN':
        return '게시글 작성자만 수정할 수 있어요.';
      case 'COMMENT_NOT_FOUND':
        return '댓글을 찾을 수 없어요.';
      case 'COMMENT_UPDATE_FORBIDDEN':
        return '댓글 작성자만 수정할 수 있어요.';
      case 'COMMENT_DELETE_FORBIDDEN':
        return '댓글 작성자만 삭제할 수 있어요.';
      case 'COMMENT_CREATION_FAILED':
        return '댓글이 등록되지 않았어요.';
      case 'MARKETPLACE_ITEM_NOT_FOUND':
        return '마켓 상품을 찾을 수 없어요.';
      case 'MARKETPLACE_ITEM_ACCESS_DENIED':
        return '이 판매글을 수정할 권한이 없어요.';
      case 'MARKETPLACE_ITEM_NOT_ACTIVE':
        return '판매 중인 상품만 채팅할 수 있어요.';
      case 'MARKETPLACE_INVALID_STATUS_TRANSITION':
        return '지금은 판매 상태를 바꿀 수 없어요.';
      case 'MARKETPLACE_INVALID_CLOTHING_ITEM':
        return '판매글에 사용할 수 없는 옷이에요.';
      case 'PAYMENT_PIN_REQUIRED':
        return '결제 PIN을 설정해 주세요.';
      case 'PAYMENT_PIN_INVALID':
        return '결제 PIN이 맞지 않아요.';
      case 'PAYMENT_INSUFFICIENT_FUNDS':
        return 'WH Pay 잔액이 부족해요.';
      case 'PAYMENT_VERIFICATION_FAILED':
        return '결제 정보를 확인하지 못했어요. 잠시 후 다시 시도해 주세요.';
      case 'INVALID_PAYMENT_STATUS':
        return '결제 상태가 올바르지 않아요.';
      case 'CONCURRENCY_CONFLICT':
      case 'PAYMENT_ITEM_ALREADY_SOLD':
        return '이미 판매된 상품이에요.';
      case 'ORDER_NOT_FOUND':
        return '결제 정보를 찾을 수 없어요.';
      case 'PG_COMMUNICATION_ERROR':
        return '결제를 완료하지 못했어요. 잠시 후 다시 시도해 주세요.';
      case 'MEDIA_NOT_FOUND':
        return '사진을 찾을 수 없어요.';
      case 'MEDIA_ACCESS_DENIED':
        return '볼 수 있는 사진이 아니에요.';
      case 'MEDIA_INVALID_TYPE':
        return 'JPG, PNG, WEBP 사진만 사용할 수 있어요.';
      case 'MEDIA_UPLOAD_FAILED':
        return '사진이 올라가지 않았어요.';
      case 'MEDIA_PROCESSING_FAILED':
        return '사진을 준비하지 못했어요.';
      case 'SERVICE_UNAVAILABLE':
        return '지금은 사용할 수 없어요. 잠시 후 다시 시도해 주세요.';
      case 'CHAT_ROOM_NOT_FOUND':
        return '채팅방을 찾을 수 없어요.';
      case 'CHAT_ROOM_ACCESS_DENIED':
        return '채팅 참여자만 볼 수 있어요.';
      case 'MESSAGE_NOT_FOUND':
        return '메시지를 찾을 수 없어요.';
      case 'MESSAGE_SEND_FAILED':
        return '메시지가 전송되지 않았어요.';
      default:
        break;
    }

    if (error.status === 403) {
      return '이 정보에 접근할 권한이 없어요.';
    }

    if (error.status === 404) {
      return '요청한 정보를 찾을 수 없어요.';
    }

    if (error.status === 409) {
      return '지금은 처리할 수 없는 요청이에요.';
    }
  }

  if (error instanceof Error && /[가-힣]/.test(error.message)) {
    return error.message;
  }

  return fallbackMessage;
}
