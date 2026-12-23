using System;
using System.Collections.Generic;
using RSBot.Core;
using RSBot.Core.Components;
using RSBot.Core.Event;
using RSBot.Core.Objects;

namespace RSBot.WebBridge.Services;

/// <summary>
///     Executes the bot commands through one serialized queue. Commands are
///     idempotent: starting a running bot is a no-op, stopping a stopped bot
///     is a no-op.
/// </summary>
public class BotCommandService
{
    private readonly IBotStateSource _source;
    private readonly System.Threading.SemaphoreSlim _gate = new(1, 1);
    private readonly HashSet<string> _enabled;

    public BotCommandService(IBotStateSource source, IEnumerable<string> enabledCommands)
    {
        _source = source;
        _enabled = new HashSet<string>(enabledCommands, StringComparer.OrdinalIgnoreCase);
    }

    public async System.Threading.Tasks.Task<Protocol.CommandResultPayload> RunAsync(string command)
    {
        if (string.IsNullOrWhiteSpace(command))
            return new Protocol.CommandResultPayload { Ok = false, Message = "Missing command" };

        if (!_enabled.Contains(command))
            return new Protocol.CommandResultPayload { Ok = false, Message = $"Unknown command '{command}'" };

        await _gate.WaitAsync();
        try
        {
            return command switch
            {
                "start" => Start(),
                "stop" => Stop(),
                "here" => Here(),
                "area" => Area(),
                "buff" => Buff(),
                "show" => Show(),
                _ => new Protocol.CommandResultPayload { Ok = false, Message = $"Unknown command '{command}'" },
            };
        }
        catch (Exception ex)
        {
            return new Protocol.CommandResultPayload { Ok = false, Message = ex.Message };
        }
        finally
        {
            _gate.Release();
        }
    }

    private Protocol.CommandResultPayload Start()
    {
        if (_source.Running)
            return new Protocol.CommandResultPayload { Ok = true, Message = "Bot is already running" };

        if (!Game.Ready || Game.Player == null)
            return new Protocol.CommandResultPayload { Ok = false, Message = "No character is in game" };

        try
        {
            Kernel.Bot?.Start();
            _source.NoteRunningSince(DateTimeOffset.UtcNow.ToUnixTimeMilliseconds());
            return new Protocol.CommandResultPayload { Ok = true, Message = $"Started [{_source.BotBase}]" };
        }
        catch (Exception ex)
        {
            return new Protocol.CommandResultPayload { Ok = false, Message = ex.Message };
        }
    }

    private Protocol.CommandResultPayload Stop()
    {
        if (!_source.Running)
            return new Protocol.CommandResultPayload { Ok = true, Message = "Bot is already stopped" };

        try
        {
            Kernel.Bot?.Stop();
            _source.NoteRunningSince(null);
            return new Protocol.CommandResultPayload { Ok = true, Message = "Stopped" };
        }
        catch (Exception ex)
        {
            return new Protocol.CommandResultPayload { Ok = false, Message = ex.Message };
        }
    }

    private Protocol.CommandResultPayload Area()
    {
        if (Game.Player == null)
            return new Protocol.CommandResultPayload { Ok = false, Message = "No character in game" };

        try
        {
            var config = PlayerConfig.Profile;
            var active = config?.Training?.Areas?.Find(a => a.IsActive);
            if (active == null)
                return new Protocol.CommandResultPayload { Ok = false, Message = "No active training area" };

            var pos = Game.Player.Movement.Source;
            active.X = pos.XOffset == 0 ? pos.X : pos.XOffset;
            active.Y = pos.YOffset == 0 ? pos.Y : pos.YOffset;
            active.Z = pos.ZOffset;
            active.Region = pos.Region.Id;
            active.Radius = 50;

            PlayerConfig.Save();
            ReturnOk("Training area set");
            return new Protocol.CommandResultPayload { Ok = true, Message = $"X {active.X}, Y {active.Y}, radius {active.Radius}" };
        }
        catch (Exception ex)
        {
            return new Protocol.CommandResultPayload { Ok = false, Message = ex.Message };
        }

        Protocol.CommandResultPayload ReturnOk(string message)
        {
            return new Protocol.CommandResultPayload { Ok = true, Message = message };
        }
    }

    private Protocol.CommandResultPayload Here()
    {
        var area = Area();
        if (!area.Ok) return area;
        return Start();
    }

    private Protocol.CommandResultPayload Buff()
    {
        if (Game.Player == null)
            return new Protocol.CommandResultPayload { Ok = false, Message = "No character in game" };

        try
        {
            var count = 0;
            foreach (var buff in SkillManager.Buffs.FindAll(p => !Game.Player.State.HasActiveBuff(p, out _) && p.CanBeCasted))
            {
                if (Game.Player.State.LifeState != LifeState.Alive) break;
                if (Game.Player.HasActiveVehicle || Game.Player.Untouchable) break;
                buff.Cast(buff: true);
                count++;
            }
            return new Protocol.CommandResultPayload { Ok = true, Message = $"Cast {count} buffs" };
        }
        catch (Exception ex)
        {
            return new Protocol.CommandResultPayload { Ok = false, Message = ex.Message };
        }
    }

    private Protocol.CommandResultPayload Show()
    {
        try
        {
            EventManager.FireEvent("OnShowBotWindow");
            return new Protocol.CommandResultPayload { Ok = true, Message = "Bot window shown" };
        }
        catch (Exception ex)
        {
            return new Protocol.CommandResultPayload { Ok = false, Message = ex.Message };
        }
    }
}
