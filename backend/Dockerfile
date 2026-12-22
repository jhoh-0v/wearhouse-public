# 빌드 단계: JDK 21 사용
FROM eclipse-temurin:21-jdk AS build

WORKDIR /workspace

# 프로젝트 루트 기준 경로로 복사 (에이전트가 루트에서 빌드한다고 가정)
COPY backend/gradlew /workspace/backend/gradlew
COPY backend/gradlew.bat /workspace/backend/gradlew.bat
COPY backend/gradle /workspace/backend/gradle
COPY backend/build.gradle /workspace/backend/build.gradle
COPY backend/settings.gradle /workspace/backend/settings.gradle
COPY backend/src /workspace/backend/src
COPY database /workspace/database

WORKDIR /workspace/backend

# Windows checkout line endings can break the wrapper in Linux containers.
RUN sed -i 's/\r$//' ./gradlew && chmod +x ./gradlew && ./gradlew --no-daemon bootJar

# 실행 단계: JRE 21 사용
FROM eclipse-temurin:21-jre

WORKDIR /app

# 빌드 결과물 복사 및 이름 변경
COPY --from=build /workspace/backend/build/libs/*.jar /app/wearhouse-backend.jar
# DB 마이그레이션 파일 포함
COPY --from=build /workspace/database/migrations /app/database/migrations

EXPOSE 8080

# Flyway가 컨테이너 내부의 마이그레이션 파일을 바라보도록 설정
ENV SPRING_FLYWAY_LOCATIONS=filesystem:/app/database/migrations

ENTRYPOINT ["java", "-jar", "/app/wearhouse-backend.jar"]
