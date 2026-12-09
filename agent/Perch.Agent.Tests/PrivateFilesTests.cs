using Perch.Agent;
using Xunit;

public sealed class PrivateFilesTests
{
    private const UnixFileMode OwnerOnly = UnixFileMode.UserRead | UnixFileMode.UserWrite;

    [Fact]
    public void SavedConfigAndItsBackupAreOwnerOnlyOnUnix()
    {
        if (OperatingSystem.IsWindows()) return; // Windows keeps the profile folder's ACLs
        var dir = Directory.CreateTempSubdirectory("perch-private-").FullName;
        try
        {
            var path = Path.Combine(dir, "config.json");
            File.WriteAllText(path, "{}");
            File.SetUnixFileMode(path, OwnerOnly | UnixFileMode.GroupRead | UnixFileMode.OtherRead); // 0644, as older versions left it
            var store = new ConfigStore(path);
            Assert.Null(store.Save("{}"));
            Assert.Equal(OwnerOnly, File.GetUnixFileMode(path));
            Assert.Equal(OwnerOnly, File.GetUnixFileMode(path + ".bak"));
        }
        finally { Directory.Delete(dir, recursive: true); }
    }

    [Fact]
    public void RestrictToOwnerTightensAnExistingFileAndIgnoresAMissingOne()
    {
        var dir = Directory.CreateTempSubdirectory("perch-private-").FullName;
        try
        {
            var path = Path.Combine(dir, "data.json");
            AppPaths.RestrictToOwner(path); // missing: no exception
            AppPaths.WriteAllTextPrivate(path, "{\"a\":1}");
            Assert.Equal("{\"a\":1}", File.ReadAllText(path));
            if (OperatingSystem.IsWindows()) return;
            Assert.Equal(OwnerOnly, File.GetUnixFileMode(path));
            File.SetUnixFileMode(path, OwnerOnly | UnixFileMode.OtherRead);
            AppPaths.RestrictToOwner(path);
            Assert.Equal(OwnerOnly, File.GetUnixFileMode(path));
        }
        finally { Directory.Delete(dir, recursive: true); }
    }

    [Fact]
    public void CreatePrivateReplacesALeftoverFileInsteadOfWritingIntoIt()
    {
        if (OperatingSystem.IsWindows()) return;
        var dir = Directory.CreateTempSubdirectory("perch-private-").FullName;
        try
        {
            var path = Path.Combine(dir, "config.json.tmp");
            File.WriteAllText(path, "old leftover content that is longer");
            File.SetUnixFileMode(path, OwnerOnly | UnixFileMode.GroupRead | UnixFileMode.OtherRead);
            AppPaths.WriteAllTextPrivate(path, "new");
            Assert.Equal("new", File.ReadAllText(path));
            Assert.Equal(OwnerOnly, File.GetUnixFileMode(path));
        }
        finally { Directory.Delete(dir, recursive: true); }
    }

    [Fact]
    public void RestrictConfigTightensABackupEvenWithoutTheConfig()
    {
        if (OperatingSystem.IsWindows()) return;
        var dir = Directory.CreateTempSubdirectory("perch-private-").FullName;
        try
        {
            var path = Path.Combine(dir, "custom.json");
            File.WriteAllText(path + ".bak", "{}");
            File.SetUnixFileMode(path + ".bak", OwnerOnly | UnixFileMode.OtherRead);
            AppPaths.RestrictConfig(path);
            Assert.Equal(OwnerOnly, File.GetUnixFileMode(path + ".bak"));
        }
        finally { Directory.Delete(dir, recursive: true); }
    }

    [Fact]
    public void MigrateLegacyDirMovesOldConfigOnceWhenNewDoesNotExist()
    {
        var root = Directory.CreateTempSubdirectory("perch-migrate-").FullName;
        try
        {
            var oldDir = Path.Combine(root, "PhoneBox");
            var newDir = Path.Combine(root, "perch");
            Directory.CreateDirectory(oldDir);
            File.WriteAllText(Path.Combine(oldDir, "config.json"), "{\"migrated\":true}");
            AppPaths.MigrateLegacyDir(oldDir, newDir);
            Assert.False(Directory.Exists(oldDir));
            Assert.Equal("{\"migrated\":true}", File.ReadAllText(Path.Combine(newDir, "config.json")));
        }
        finally { Directory.Delete(root, recursive: true); }
    }

    [Fact]
    public void MigrateLegacyDirCopiesIntoExistingTargetOnlyWhenConfigMissing()
    {
        var root = Directory.CreateTempSubdirectory("perch-migrate-").FullName;
        try
        {
            var oldDir = Path.Combine(root, "PhoneBox");
            var newDir = Path.Combine(root, "perch");
            Directory.CreateDirectory(oldDir);
            Directory.CreateDirectory(Path.Combine(newDir, "app"));
            File.WriteAllText(Path.Combine(oldDir, "config.json"), "{\"old\":1}");
            AppPaths.MigrateLegacyDir(oldDir, newDir);
            Assert.Equal("{\"old\":1}", File.ReadAllText(Path.Combine(newDir, "config.json")));

            // Once the new config exists, subsequent calls never overwrite it.
            Directory.CreateDirectory(oldDir);
            File.WriteAllText(Path.Combine(oldDir, "config.json"), "{\"old\":2}");
            AppPaths.MigrateLegacyDir(oldDir, newDir);
            Assert.Equal("{\"old\":1}", File.ReadAllText(Path.Combine(newDir, "config.json")));
        }
        finally { Directory.Delete(root, recursive: true); }
    }
}
