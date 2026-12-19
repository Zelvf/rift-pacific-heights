#pragma once
#include "CoreMinimal.h"
#include "GameFramework/GameModeBase.h"
#include "RiftMode.generated.h"

class IWebSocket;
class UProceduralMeshComponent;
class ACameraActor;
class UInstancedStaticMeshComponent;
class UMaterialInstanceDynamic;
class UDirectionalLightComponent;
class USkyLightComponent;
class UPointLightComponent;

struct FRiftSection {
  int32 Part = 0, Material = 0;
  TArray<FVector> Verts, Normals;
  TArray<FVector2D> UV;
  TArray<int32> Indices;
  TArray<FColor> Tint;
};

struct FRiftUnit {
  UProceduralMeshComponent *Body = nullptr;
  UProceduralMeshComponent *Leg[4] = {};
  double Phase = 0;
  double Weight = 0;
  bool Active = false;
};

UCLASS()
class ARiftMode : public AGameModeBase {
  GENERATED_BODY()
public:
  ARiftMode();
  virtual void BeginPlay() override;
  virtual void Tick(float Dt) override;
  virtual void EndPlay(const EEndPlayReason::Type Reason) override;

private:
  void Connect();
  void Frame(const FString &Message);
  void Weather(float Dt);
  bool LoadSections();
  UProceduralMeshComponent *Part(int32 Id, USceneComponent *Parent,
                                 int32 Face = 0, int32 Color = 2);
  TSharedPtr<IWebSocket> Link;
  TArray<FRiftSection> Sections;
  TMap<FString, FRiftUnit> Units;
  ACameraActor *Camera = nullptr;
  UProceduralMeshComponent *Weapon = nullptr;
  UMaterialInstanceDynamic *Street = nullptr;
  UDirectionalLightComponent *Sun = nullptr;
  USkyLightComponent *Sky = nullptr;
  UInstancedStaticMeshComponent *Rain = nullptr;
  TArray<UPointLightComponent *> Lamps;
  double Seconds = 0, RetryAt = 0;
  int32 View = 0;
};
