using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;

namespace RSBot.WebBridge.Interop;

/// <summary>
///     Something inside another OasisBot plugin, reached by name because most of
///     those classes are internal. They are all declared in <see cref="Upstream" />,
///     and the build checks every one of them against the bot's real DLLs.
/// </summary>
internal sealed class Member
{
    private const BindingFlags Flags =
        BindingFlags.Public
        | BindingFlags.NonPublic
        | BindingFlags.Static
        | BindingFlags.Instance
        | BindingFlags.FlattenHierarchy;

    private readonly string _type;
    private readonly string _name;
    private readonly int _arguments;
    private MemberInfo _info;

    /// <param name="type">Full name. Its first two parts are the plugin's assembly.</param>
    /// <param name="name">A field, property, event or method. ".ctor" creates the type.</param>
    /// <param name="arguments">How many a method takes, or -1 when it isn't a method.</param>
    public Member(string type, string name, int arguments = -1)
    {
        _type = type;
        _name = name;
        _arguments = arguments;
        All.Add(this);
    }

    /// <summary>Every declared member, for the check in the build.</summary>
    public static List<Member> All { get; } = new();

    public string Plugin => string.Join('.', _type.Split('.').Take(2));

    public bool Exists => TryResolve() != null;

    public override string ToString() => $"{_type}.{_name}";

    public object Get(object target = null) =>
        Resolve() switch
        {
            PropertyInfo property => property.GetValue(target),
            FieldInfo field => field.GetValue(target),
            _ => throw new InvalidOperationException($"{this} can't be read."),
        };

    public T Get<T>(object target = null) => (T)Get(target);

    public void Set(object target, object value)
    {
        switch (Resolve())
        {
            case PropertyInfo property:
                property.SetValue(target, value);
                break;
            case FieldInfo field:
                field.SetValue(target, value);
                break;
            default:
                throw new InvalidOperationException($"{this} can't be changed.");
        }
    }

    public object Call(object target = null, params object[] arguments)
    {
        try
        {
            return Resolve() switch
            {
                ConstructorInfo constructor => constructor.Invoke(arguments),
                MethodInfo method => method.Invoke(target, arguments),
                _ => throw new InvalidOperationException($"{this} can't be called."),
            };
        }
        catch (TargetInvocationException ex) when (ex.InnerException != null)
        {
            throw ex.InnerException;
        }
    }

    public void Listen(object target, Delegate handler) => ((EventInfo)Resolve()).AddEventHandler(target, handler);

    private MemberInfo Resolve() =>
        TryResolve()
        ?? throw new BridgeException($"This OasisBot version doesn't have {this}. The WebBridge plugin needs an update.");

    private MemberInfo TryResolve()
    {
        if (_info != null)
            return _info;

        var type = AppDomain
            .CurrentDomain.GetAssemblies()
            .FirstOrDefault(assembly => assembly.GetName().Name == Plugin)
            ?.GetType(_type);
        if (type == null)
            return null;

        return _info = _name == ".ctor"
            ? type.GetConstructors(Flags).FirstOrDefault(c => !c.IsStatic && c.GetParameters().Length == _arguments)
            : type.GetMember(_name, Flags)
                .FirstOrDefault(member =>
                    member is MethodInfo method ? method.GetParameters().Length == _arguments : _arguments < 0
                );
    }
}

/// <summary>A problem worth showing to the user as it is.</summary>
internal sealed class BridgeException : Exception
{
    public BridgeException(string message)
        : base(message) { }
}
