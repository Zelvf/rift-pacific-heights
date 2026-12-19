using UnrealBuildTool;
public class RiftUE : ModuleRules {
    public RiftUE(ReadOnlyTargetRules target) : base(target) {
        PCHUsage = PCHUsageMode.UseExplicitOrSharedPCHs;
        PublicDependencyModuleNames.AddRange(new string[]{"Core","CoreUObject","Engine","ProceduralMeshComponent","Json","WebSockets"});
    }
}
