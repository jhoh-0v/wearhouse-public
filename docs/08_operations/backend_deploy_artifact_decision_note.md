# Backend Deploy Artifact Decision Note

## 목적

이 문서는 release candidate 준비를 위한 backend deploy artifact 기본안을 고정한다.

## 현재 결정

- 방향 확정
  - release candidate backend deploy artifact 기본안은 `container image`
  - local `bootRun` 또는 runnable jar는 local/runtime evidence 용도
  - versioning 기본안은 `git sha + rc tag`
- 세부값 미정
  - image registry
  - repository path
  - image naming convention
- 자산 상태
  - 초기 자산 추가됨
    - [backend/Dockerfile](/C:/WearHouse-Project/backend/Dockerfile)
    - [.dockerignore](/C:/WearHouse-Project/.dockerignore)
    - [build_backend_container_image.ps1](/C:/WearHouse-Project/scripts/build_backend_container_image.ps1)
  - 자산 미구축
    - registry publish path
    - external staging deploy integration

## 배경

현재 저장소에는 backend local boot evidence와 Gradle build evidence가 있다. 다만 release candidate deploy artifact는 local jar와 구분되어야 하며, 운영 기본안은 container image다.

## 적용 규칙

1. release candidate 배포 산출물은 container image로 본다.
2. local runnable jar는 운영 배포 artifact로 보지 않는다.
3. build/versioning 기준은 `git sha + rc tag`를 따른다.
4. registry/provider 세부값은 아직 미정이며 invent 하지 않는다.

## 현재 실행 자산

- image build 자산
  - [backend/Dockerfile](/C:/WearHouse-Project/backend/Dockerfile)
  - [build_backend_container_image.ps1](/C:/WearHouse-Project/scripts/build_backend_container_image.ps1)
- build context hygiene
  - [.dockerignore](/C:/WearHouse-Project/.dockerignore)

## 완료 기준

이 문서는 아래가 충족될 때 decision note로 유지 가능하다.

1. deploy artifact 기본안이 `container image`로 명시됨
2. local jar와 release artifact 경계가 분리됨
3. versioning 기본안이 `git sha + rc tag`로 기록됨
4. registry/path/provider는 세부값 미정으로 남김

## legacy note

`frontend/` build artifact는 current active release candidate backend artifact 기준이 아니다.
