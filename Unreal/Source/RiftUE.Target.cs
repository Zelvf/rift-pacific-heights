using UnrealBuildTool;
public class RiftUETarget : TargetRules {
    public RiftUETarget(TargetInfo target) : base(target) {
        Type = TargetType.Game;
        DefaultBuildSettings = BuildSettingsVersion.Latest;
        IncludeOrderVersion = EngineIncludeOrderVersion.Latest;
        ExtraModuleNames.Add("RiftUE");
    }
}
