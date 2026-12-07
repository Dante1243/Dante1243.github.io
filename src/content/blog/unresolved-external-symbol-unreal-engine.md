---
title: "Unresolved external symbol in Unreal Engine: finding the missing module"
description: "Why Unreal C++ code compiles and then fails with LNK2019, how to find the module a symbol belongs to, and how to find the first real error in a long build log."
date: 2026-12-07T12:01:00Z
tags: ["C++", "Debugging"]
plugin: build-error-doctor
draft: true
---

An `unresolved external symbol` error (LNK2019) in an Unreal project often comes from code that includes an engine header without listing that header's module in `Build.cs`. The code compiles, and the linker then cannot find the function. The linker names the symbol, not the module. The Build Error Doctor plugin explains the errors of a failed build, names the missing module and can add it to `Build.cs`.

## Background

Our C++ builds sometimes failed with long output, and the first real error was buried among follow-on errors.

## Why the code compiles and the link fails

[UnrealBuildTool](https://dev.epicgames.com/documentation/en-us/unreal-engine/unreal-build-tool-in-unreal-engine) compiles each module with the include paths of its dependencies, and it follows public dependencies recursively to collect them (`FindModulesInPublicCompileEnvironment` in `UEBuildModule.cs`). Linking works differently. `SetupPrivateLinkEnvironment` links the module's own dependencies and goes further only for static libraries. A comment in that function gives the reason: static libraries do not contain the symbols of their dependencies.

`Engine.Build.cs` lists GameplayTags as a public dependency of the Engine module. A game module that depends on Engine, and not on GameplayTags, can include `GameplayTagContainer.h` and compile a call to `FGameplayTag::RequestGameplayTag`. The GameplayTags import library is not linked, so the link fails. On UE 5.8 that one call produced four errors:

```text
CaseGameplayTags.cpp.obj : error LNK2019: unresolved external symbol "__declspec(dllimport) public: static struct FGameplayTag __cdecl FGameplayTag::RequestGameplayTag(class FName const &,bool)" (__imp_?RequestGameplayTag@FGameplayTag@@SA?AU1@AEBVFName@@_N@Z) referenced in function ...
CaseGameplayTags.cpp.obj : error LNK2019: unresolved external symbol "__declspec(dllimport) public: struct FGameplayTag __cdecl UGameplayTagsManager::RequestGameplayTag(class FName,bool)const " ...
CaseGameplayTags.cpp.obj : error LNK2019: unresolved external symbol "__declspec(dllimport) private: static void __cdecl UGameplayTagsManager::InitializeManager(void)" ...
CaseGameplayTags.cpp.obj : error LNK2019: unresolved external symbol "__declspec(dllimport) private: static class UGameplayTagsManager * UGameplayTagsManager::SingletonManager" ...
UnrealEditor-BrokenGame.dll : fatal error LNK1120: 4 unresolved externals
```

The fix is one line in the module's `Build.cs`:

```csharp
PrivateDependencyModuleNames.Add("GameplayTags");
```

To find the module by hand, find the header that declares the symbol. The module is the one the header's folder belongs to, and its name is in the `<MODULE>_API` macro on the declaration, for example `GAMEPLAYTAGS_API`. The [module properties page](https://dev.epicgames.com/documentation/en-us/unreal-engine/module-properties-in-unreal-engine) describes the public and private dependency lists.

## Other causes of the same error

The linker prints the same message for problems that a `Build.cs` change does not fix:

- **The function is not exported.** A class marked `UCLASS(MinimalAPI)` exports only the members that have the module's `_API` macro. `UPoseAsset` is `MinimalAPI`, and its `GetBasePoseName` function has no `ENGINE_API`, so calling it from another module fails to link with any dependency list. The fix is to use another function.
- **The function is declared and never defined.**
- **The symbol name depends on the engine version.** For a class whose module is missing, the 5.4 linker names `GetPrivateStaticClass(void)` and the 5.8 linker names `Z_Construct_UClass_<Class>(enum ETypeConstructPhase)`.

## Follow-on errors

One mistake can produce many errors. A missing include in the header of a class derived from `ACharacter` produced 26 errors on UE 5.8 and 22 on 5.4, spread over the header, its `.cpp` and the generated `.gen.cpp`. Only the first one needed a fix.

![Seven errors from one missing include: the fix first, and the six follow-on errors grouped under it](../../assets/plugins/build-error-doctor/04_cascade.webp)

Some errors depend on how the module is built. A game module is compiled as unity files only when it has 32 or more source files (`MinGameModuleSourceFilesForUnityBuild`), and [adaptive unity](https://dev.epicgames.com/documentation/en-us/unreal-engine/build-configuration-for-unreal-engine) compiles the files you are editing on their own. A missing include can therefore build on your machine and fail in a clean build on another one.

The error format also changed. From 5.6, UnrealBuildTool passes `/diagnostics:caret` to the Microsoft compiler, so an error is reported as `File.cpp(3,1)` followed by the source line and a caret under the column. On 5.4 and 5.5 it is `File.cpp(3)`.

## Where the build logs are

| Build | Log |
|---|---|
| Visual Studio, Rider or `Build.bat`, installed engine | `%LOCALAPPDATA%\UnrealBuildTool\Log.txt` |
| The same, source-built engine | `Engine\Programs\UnrealBuildTool\Log.txt` |
| Packaging (AutomationTool) | `UBA-<Target>-<Platform>-<Config>.txt` under `%APPDATA%\Unreal Engine\AutomationTool\Logs\` |
| Live Coding | The Live Coding console |

A failed [Live Coding](https://dev.epicgames.com/documentation/en-us/unreal-engine/using-live-coding-to-recompile-unreal-engine-applications-at-runtime) compile writes one line to the editor log: "Live coding failed, please see Live console for more information". Both the start and the failure of a compile are fixed lines in the `LogLiveCoding` category, so editor code can watch for them in a log output device. Build Error Doctor does it like this:

```cpp
static const FName LogLiveCoding(TEXT("LogLiveCoding"));
if (Category != LogLiveCoding || V == nullptr)
{
	return;
}
const FStringView Message(V);
FScopeLock ScopeLock(&Lock);
if (Message.StartsWith(TEXT("Starting Live Coding compile.")))
{
	bActive = true;
	Current = FCompile();
	Current.StartUtc = FDateTime::UtcNow();
	return;
}

EOutcome Outcome = EOutcome::None;
if (Message.StartsWith(TEXT("Live coding failed")))
{
	Outcome = EOutcome::Failed;
}
```

## How Build Error Doctor explains a build

After a failed Live Coding compile, the plugin shows a notification with the number of problems it explained, or opens its panel, depending on a setting. **Explain Last Build** reads UnrealBuildTool's log, so it also covers builds started from Visual Studio, Rider, `Build.bat` or packaging. Output from anywhere else, such as a CI job, can be pasted.

![One Live Coding compile: 9 errors, 5 causes, each with its fix](../../assets/plugins/build-error-doctor/01_hero.webp)

For a linker error, the plugin looks up the symbol in an index of the engine's import libraries. The index also covers engine plugins, plugins installed from Fab and the project's own plugins. On UE 5.8 it holds 356,208 symbols from 2,269 import libraries. The first index takes about 10 to 20 seconds to build and is then cached.

Follow-on errors are grouped under the error that caused them, and the cards are ordered by build stage. A catalog of 2,714 compiler, linker, Unreal Header Tool and UnrealBuildTool messages gives each recognised message a title and its usual cause in an Unreal project. In the plugin's tests, a log with 4,501 errors was reduced to 141 findings in 0.25 seconds on UE 5.8.

## Fixes

For the common cases, a card has a fix:

- add a module to `Build.cs`
- enable a plugin in the `.uproject` or `.uplugin`
- add the `_API` macro to a declaration in your own module
- add or correct an `#include`
- correct a misspelled module name
- add `inline`
- add the `.generated.h` include, or move it to the end of the includes
- add `GENERATED_BODY()`

The change is shown as a diff before anything is written, and a copy of the file goes to `Saved/BuildErrorDoctor/Backups` first. **Undo Last Fix** puts the copy back.

![The diff of a fix before it is applied](../../assets/plugins/build-error-doctor/03_diff.webp)

In a test on UE 5.8, Live Coding picked up the `Build.cs` change, and the next compile succeeded without restarting the editor.

## Usage

Open **Tools > Programming > Build Error Doctor**, or use the drop-down next to the Compile button in the status bar, which has **Explain Last Build**. The console commands are `BuildErrorDoctor.Open`, `BuildErrorDoctor.ExplainLastBuild`, `BuildErrorDoctor.ExplainFile <path>` and `BuildErrorDoctor.Report`. **Editor Preferences > Plugins > Build Error Doctor** sets what happens after a failed compile (open the panel, show a notification or do nothing) and whether the last build is checked when the editor starts.

To try it, call `FGameplayTag::RequestGameplayTag(TEXT("A.B"))` in a module whose `Build.cs` does not list GameplayTags, and press Ctrl+Alt+F11.

## Limits

- The plugin runs in the editor on Windows.
- It edits only files of the open project. It does not change engine files, `Intermediate`, `Binaries`, `Saved` or generated code.
- A log from another project gets explanations and no fixes.
- When several modules export the same symbol, it does not pick one for you.
- It cannot fix a call to an engine function that is not exported. It suggests using another function.
- Warnings are shown only for builds without errors.
