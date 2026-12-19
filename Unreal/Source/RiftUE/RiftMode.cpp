#include "RiftMode.h"
#include "Camera/CameraActor.h"
#include "Camera/CameraComponent.h"
#include "Components/DirectionalLightComponent.h"
#include "Components/ExponentialHeightFogComponent.h"
#include "Components/InstancedStaticMeshComponent.h"
#include "Components/PointLightComponent.h"
#include "Components/SkyAtmosphereComponent.h"
#include "Components/SkyLightComponent.h"
#include "Engine/StaticMesh.h"
#include "Engine/World.h"
#include "GameFramework/PlayerController.h"
#include "IWebSocket.h"
#include "Json.h"
#include "Materials/MaterialInstanceDynamic.h"
#include "Misc/CommandLine.h"
#include "Misc/FileHelper.h"
#include "Misc/Paths.h"
#include "ProceduralMeshComponent.h"
#include "Serialization/MemoryReader.h"
#include "WebSocketsModule.h"

IMPLEMENT_PRIMARY_GAME_MODULE(FDefaultGameModuleImpl, RiftUE, "RiftUE");

ARiftMode::ARiftMode() {
  DefaultPawnClass = nullptr;
  PrimaryActorTick.bCanEverTick = true;
  PrimaryActorTick.bStartWithTickEnabled = true;
}

bool ARiftMode::LoadSections() {
  TArray<uint8> Bytes;
  if (!FFileHelper::LoadFileToArray(
          Bytes, *(FPaths::ProjectContentDir() / TEXT("RiftData/City.bin"))))
    return false;
  FMemoryReader In(Bytes);
  while (!In.AtEnd()) {
    int32 Key = 0, N = 0, M = 0;
    In << Key << N << M;
    if (In.IsError() || Key < 0 || Key > 63 || N < 1 || N > 500000 || M < 3 ||
        M > 1500000 || M % 3 || In.TotalSize() - In.Tell() < 36LL * N + 4LL * M)
      return false;
    FRiftSection &S = Sections.AddDefaulted_GetRef();
    S.Part = Key / 10;
    S.Material = Key % 10;
    for (int32 i = 0; i < N; ++i) {
      float X, Y, Z, A, B, C, U, V;
      uint32 RGB;
      In << X << Y << Z << A << B << C << U << V << RGB;
      S.Verts.Emplace(X, Y, Z);
      S.Normals.Emplace(A, B, C);
      S.UV.Emplace(U, V);
      S.Tint.Add(FLinearColor::FromSRGBColor(
                     FColor((RGB >> 16) & 255, (RGB >> 8) & 255, RGB & 255))
                     .ToFColor(false));
    }
    S.Indices.SetNumUninitialized(M);
    In.Serialize(S.Indices.GetData(), 4LL * M);
    for (int32 I : S.Indices)
      if (I < 0 || I >= N)
        return false;
    if (In.IsError())
      return false;
  }
  return Sections.Num() > 0;
}

UProceduralMeshComponent *ARiftMode::Part(int32 Id, USceneComponent *Parent,
                                          int32 Face, int32 Color) {
  auto *Mesh = NewObject<UProceduralMeshComponent>(this);
  if (Parent)
    Mesh->SetupAttachment(Parent);
  Mesh->SetCollisionEnabled(ECollisionEnabled::NoCollision);
  Mesh->SetCastShadow(Id != 1);
  Mesh->RegisterComponent();
  int32 Slot = 0;
  for (const FRiftSection &S : Sections)
    if (S.Part == Id) {
      int32 Surface = S.Material;
      TArray<FVector2D> UV = S.UV;
      TArray<FColor> Tint = S.Tint;
      if (S.Material == 2 && Face > 0) {
        Surface = Face == 1 ? 4 : 5 + (Face - 2) / 4;
        if (Face >= 2) {
          int32 tile = (Face - 2) % 4;
          for (auto &P : UV)
            P = FVector2D((P.X + tile % 2) / 2., (P.Y + tile / 2) / 2.);
        }
      }
      if (Id >= 2 && S.Material == 0) {
        const uint32 Palette[] = {0x688652, 0x446ba1, 0xc3904d, 0x9f4242,
                                  0x348a84, 0x8a579b, 0xc1683f, 0x9cabb2,
                                  0x4f5564, 0xa97581};
        auto Uniform = [](uint32 V) {
          return FLinearColor::FromSRGBColor(
                     FColor((V >> 16) & 255, (V >> 8) & 255, V & 255))
              .ToFColor(false);
        };
        const auto Old = Uniform(Palette[2]),
                   New = Uniform(Palette[FMath::Clamp(Color, 0, 9)]);
        for (auto &T : Tint)
          if (T == Old)
            T = New;
      }
      Mesh->CreateMeshSection(Slot, S.Verts, S.Indices, S.Normals, UV, Tint,
                              TArray<FProcMeshTangent>(), false);
      const FString Path = FString::Printf(
          TEXT("/Game/RiftMaterials/RiftSurface%d.RiftSurface%d"), Surface,
          Surface);
      if (UMaterialInterface *Mat =
              LoadObject<UMaterialInterface>(nullptr, *Path)) {
        Mesh->SetMaterial(Slot, Mat);
        if (!Id && !S.Material)
          Street = Mesh->CreateDynamicMaterialInstance(Slot);
      }
      ++Slot;
    }
  return Mesh;
}

void ARiftMode::BeginPlay() {
  Super::BeginPlay();
  SetActorHiddenInGame(false);
  FParse::Value(FCommandLine::Get(), TEXT("RiftView="), View);
  if (!LoadSections()) {
    UE_LOG(LogTemp, Error, TEXT("Rift city data invalid"));
    return;
  }
  Part(0, nullptr);
  Camera = GetWorld()->SpawnActor<ACameraActor>();
  Camera->SetActorLocationAndRotation(FVector(-2900, 180, 366),
                                      FRotator(-1, -4, 0));
  Camera->GetCameraComponent()->bConstrainAspectRatio = false;
  if (APlayerController *PC = GetWorld()->GetFirstPlayerController()) {
    PC->bAutoManageActiveCameraTarget = false;
    PC->SetViewTarget(Camera);
  }
  Weapon = Part(1, Camera->GetCameraComponent());
  Weapon->SetVisibility(false);
  Sun = NewObject<UDirectionalLightComponent>(this);
  Sun->SetMobility(EComponentMobility::Movable);
  Sun->SetAtmosphereSunLight(true);
  Sun->RegisterComponent();
  auto *Air = NewObject<USkyAtmosphereComponent>(this);
  Air->RegisterComponent();
  auto *Fog = NewObject<UExponentialHeightFogComponent>(this);
  Fog->SetFogDensity(.009f);
  Fog->RegisterComponent();
  Sky = NewObject<USkyLightComponent>(this);
  Sky->SetMobility(EComponentMobility::Movable);
  Sky->SetIntensity(1.2f);
  Sky->RegisterComponent();
  for (int32 X : {-3500, 0, 3500})
    for (int32 Y : {-650, 650}) {
      auto *Lamp = NewObject<UPointLightComponent>(this);
      Lamp->SetMobility(EComponentMobility::Movable);
      Lamp->SetWorldLocation(FVector(X, Y, 465 - X * .079));
      Lamp->SetLightColor(FLinearColor(1.f, .65f, .32f));
      Lamp->SetCastShadows(false);
      Lamp->SetAttenuationRadius(1450);
      Lamp->RegisterComponent();
      Lamps.Add(Lamp);
    }
  Rain = NewObject<UInstancedStaticMeshComponent>(this);
  Rain->SetStaticMesh(
      LoadObject<UStaticMesh>(nullptr, TEXT("/Engine/BasicShapes/Cube.Cube")));
  Rain->SetCollisionEnabled(ECollisionEnabled::NoCollision);
  Rain->SetCastShadow(false);
  Rain->RegisterComponent();
  for (int32 i = 0; i < 460; ++i)
    Rain->AddInstance(FTransform::Identity);
  Seconds = FDateTime::UtcNow().ToUnixTimestamp() % 360;
  Weather(0);
  Connect();
}

void ARiftMode::Connect() {
  RetryAt = GetWorld()->GetTimeSeconds() + 4;
  Link = FWebSocketsModule::Get().CreateWebSocket(
      FString::Printf(TEXT("ws://127.0.0.1:8790/view/%d"), View));
  Link->OnMessage().AddUObject(this, &ARiftMode::Frame);
  Link->Connect();
}
void ARiftMode::EndPlay(const EEndPlayReason::Type Reason) {
  if (Link) {
    Link->OnMessage().RemoveAll(this);
    Link->Close();
    Link.Reset();
  }
  Super::EndPlay(Reason);
}
void ARiftMode::Frame(const FString &Message) {
  TSharedPtr<FJsonObject> Root;
  if (!FJsonSerializer::Deserialize(TJsonReaderFactory<>::Create(Message),
                                    Root) ||
      !Root)
    return;
  for (auto &Pair : Units)
    Pair.Value.Active = false;
  if (Root->HasField(TEXT("idle"))) {
    Camera->SetActorLocationAndRotation(FVector(-2900, 180, 366),
                                        FRotator(-1, -4, 0));
    Weapon->SetVisibility(false);
  } else {
    const FString Id = Root->GetStringField(TEXT("id"));
    Seconds = FMath::Fmod(Root->GetNumberField(TEXT("time")), 360.);
    for (const auto &Entry : Root->GetArrayField(TEXT("state"))) {
      const auto &P = Entry->AsObject();
      const FString Key = P->GetStringField(TEXT("id"));
      const double Z = P->GetNumberField(TEXT("z")),
                   X = P->GetNumberField(TEXT("x"));
      const FVector Base(-Z * 100, X * 100, P->GetNumberField(TEXT("y")) * 100);
      if (Key == Id) {
        const double Pitch = Root->GetNumberField(TEXT("b")),
                     Yaw = Root->GetNumberField(TEXT("a"));
        Camera->SetActorLocationAndRotation(
            Base + FVector(0, 0, 160),
            FRotator(FMath::RadiansToDegrees(Pitch),
                     -FMath::RadiansToDegrees(Yaw), 0));
        const bool Aim = Root->GetBoolField(TEXT("aim"));
        bool Scoped = P->GetBoolField(TEXT("sniper")) && !Aim &&
                      !P->GetBoolField(TEXT("loading")) &&
                      !P->GetBoolField(TEXT("climbing"));
        Camera->GetCameraComponent()->SetFieldOfView(Scoped ? 21.f
                                                     : Aim  ? 68.f
                                                            : 104.f);
        Weapon->SetVisibility(!Scoped && !P->GetBoolField(TEXT("climbing")));
        Weapon->SetRelativeLocationAndRotation(
            FVector(P->GetBoolField(TEXT("shot")) ? 43 : 48, Aim ? 0 : 27,
                    Aim ? -19 : -29),
            FRotator(P->GetBoolField(TEXT("loading")) ? -33 : 0, Aim ? 0 : -5,
                     0));
      } else {
        FRiftUnit &U = Units.FindOrAdd(Key);
        if (!U.Body) {
          int32 Face = P->GetIntegerField(TEXT("face")),
                Color = P->GetIntegerField(TEXT("color"));
          U.Body = Part(2, nullptr, Face, Color);
          U.Body->SetWorldLocation(Base);
          for (int32 j = 0; j < 4; j++) {
            U.Leg[j] = Part(3 + j, j % 2 ? U.Leg[j - 1] : U.Body, Face, Color);
            U.Leg[j]->SetRelativeLocation(
                j % 2 ? FVector(0, 0, -40.3)
                      : FVector(0, j < 2 ? -10.1 : 10.1, 90.4));
          }
        }
        U.Active = true;
        U.Weight =
            FVector::Dist(U.Body->GetComponentLocation(), Base) > 1 ? 1 : 0;
        U.Body->SetWorldLocationAndRotation(
            Base,
            FRotator(0, -FMath::RadiansToDegrees(P->GetNumberField(TEXT("a"))),
                     0));
      }
    }
  }
  for (auto It = Units.CreateIterator(); It; ++It)
    if (!It.Value().Active) {
      for (auto *L : It.Value().Leg)
        L->DestroyComponent();
      It.Value().Body->DestroyComponent();
      It.RemoveCurrent();
    }
}

void ARiftMode::Weather(float Dt) {
  Seconds = FMath::Fmod(Seconds + Dt, 360.);
  double Day = FMath::Cos(Seconds * PI / 180.);
  double Wet =
      FMath::Clamp((FMath::Sin(Seconds * PI / 60.) - .25) * 3., 0., 1.);
  Sun->SetWorldRotation(FRotator(-FMath::Max(7., Day * 63.), 36 + Seconds, 0));
  Sun->SetIntensity(float((.36 + FMath::Max(Day, 0.) * 8) * (1 - .55 * Wet)));
  Sun->SetLightColor(Day < 0
                         ? FLinearColor(.35, .49, 1.)
                         : FLinearColor(1., .72 + .25 * Day, .54 + .4 * Day));
  for (auto *L : Lamps)
    L->SetIntensity(Day < .15 ? 4800.f : 0.f);
  if (Street)
    Street->SetScalarParameterValue(TEXT("Roughness"), float(.72 - .54 * Wet));
  Rain->SetVisibility(Wet > .01);
  if (Wet > .01)
    for (int32 i = 0; i < 460; i++) {
      FVector Offset((i * 1619) % 1801 - 900, (i * 997) % 1801 - 900,
                     900 - FMath::Fmod(Seconds * 1080 + i * 137., 1380.));
      Rain->UpdateInstanceTransform(
          i,
          FTransform(FRotator(9, 0, 0), Camera->GetActorLocation() + Offset,
                     FVector(.004, .004, .22 * Wet)),
          true, i == 459, true);
    }
}
void ARiftMode::Tick(float Dt) {
  Super::Tick(Dt);
  if (!Camera)
    return;
  if (Link && !Link->IsConnected() && GetWorld()->GetTimeSeconds() > RetryAt)
    Connect();
  Weather(Dt);
  for (auto &Pair : Units) {
    auto &U = Pair.Value;
    U.Phase += Dt * 12.;
    for (int32 j = 0; j < 4; j += 2) {
      double Side = j ? 1. : -1.;
      U.Leg[j]->SetRelativeRotation(FRotator(
          9 + Side * U.Weight * FMath::Sin(U.Phase) * 29, 0, Side * 5));
      U.Leg[j + 1]->SetRelativeRotation(FRotator(
          -14 - U.Weight * FMath::Max(0., Side * FMath::Cos(U.Phase)) * 35, 0,
          0));
    }
  }
}
