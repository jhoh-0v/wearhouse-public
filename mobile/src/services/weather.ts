import * as Location from 'expo-location';

import {
  getCurrentWeather,
  searchWeatherLocations as searchBackendWeatherLocations,
} from './api';

export type WeatherSnapshot = {
  locationLabel: string;
  weatherCondition: string;
  temperatureCelsius: number;
};

export type WeatherLocationSearchResult = {
  id: string;
  label: string;
  latitude: number;
  longitude: number;
};

type WeatherCoordinates = {
  latitude: number;
  longitude: number;
  locationLabel: string;
};

const REGION_LABELS: Record<string, string> = {
  Seoul: '서울',
  Busan: '부산',
  Daegu: '대구',
  Incheon: '인천',
  Gwangju: '광주',
  Daejeon: '대전',
  Ulsan: '울산',
  Sejong: '세종',
  Gyeonggi: '경기',
  Gangwon: '강원',
  Chungbuk: '충북',
  'North Chungcheong': '충북',
  Chungnam: '충남',
  'South Chungcheong': '충남',
  Jeonbuk: '전북',
  'North Jeolla': '전북',
  Jeonnam: '전남',
  'South Jeolla': '전남',
  Gyeongbuk: '경북',
  'North Gyeongsang': '경북',
  Gyeongnam: '경남',
  'South Gyeongsang': '경남',
  Jeju: '제주',
};

export function getWeatherConditionLabel(condition: string | null | undefined) {
  switch (condition) {
    case 'clear':
      return '맑음';
    case 'cloudy':
      return '흐림';
    case 'fog':
      return '안개';
    case 'rain':
      return '비';
    case 'snow':
      return '눈';
    case 'storm':
      return '뇌우';
    default:
      return '알 수 없음';
  }
}

export async function getCurrentCoordinates() {
  const permission = await Location.requestForegroundPermissionsAsync();
  if (!permission.granted) {
    throw new Error('위치 권한이 필요해요.');
  }

  const position = await Location.getCurrentPositionAsync({
    accuracy: Location.Accuracy.Balanced,
  });

  const locationLabel = await resolveCurrentLocationLabel(
    position.coords.latitude,
    position.coords.longitude
  );

  return {
    latitude: position.coords.latitude,
    longitude: position.coords.longitude,
    locationLabel,
  } satisfies WeatherCoordinates;
}

async function resolveCurrentLocationLabel(latitude: number, longitude: number) {
  try {
    const [address] = await Location.reverseGeocodeAsync({ latitude, longitude });
    const label =
      address?.city ||
      address?.district ||
      address?.subregion ||
      address?.region ||
      address?.country ||
      '';

    return normalizeRegionLabel(label) || '내 위치';
  } catch {
    return '내 위치';
  }
}

function normalizeRegionLabel(label: string) {
  const trimmed = label.trim();
  if (!trimmed) {
    return '';
  }

  const mapped = REGION_LABELS[trimmed] ?? trimmed;
  return mapped
    .replace(/특별시$/, '')
    .replace(/광역시$/, '')
    .replace(/특별자치시$/, '')
    .replace(/특별자치도$/, '')
    .replace(/자치도$/, '')
    .trim();
}

export async function fetchWeatherForCoordinates(
  accessToken: string,
  latitude: number,
  longitude: number,
  locationLabel: string
): Promise<WeatherSnapshot> {
  const response = await getCurrentWeather(accessToken, {
    latitude,
    longitude,
    location_label: locationLabel,
  });

  return {
    locationLabel: response.data.location_label,
    weatherCondition: response.data.weather_condition,
    temperatureCelsius: response.data.temperature_celsius,
  };
}

export async function searchWeatherLocations(
  accessToken: string,
  query: string
): Promise<WeatherLocationSearchResult[]> {
  const normalizedQuery = query.trim();

  if (normalizedQuery.length < 2) {
    return [];
  }

  const response = await searchBackendWeatherLocations(accessToken, normalizedQuery);

  return response.data.locations.map((result) => ({
    id: result.id,
    label: result.label,
    latitude: result.latitude,
    longitude: result.longitude,
  }));
}
