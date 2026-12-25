"""Press one named control in the window in use, for a person who named it.

Reads {"names": [...]} on the first line and prints the one control it found as
{"name", "role"}. It is pressed only after a second line says "press", so the
app can refuse a control that would send, buy or delete something. The names of
other controls never leave this process.
"""

import json
import sys
import time

import gi

gi.require_version("Atspi", "2.0")
from gi.repository import Atspi, Gio, GLib

S, R = Atspi.StateType, Atspi.Role
ROLES = [
    R.PUSH_BUTTON,
    R.TOGGLE_BUTTON,
    R.LINK,
    R.CHECK_BOX,
    R.RADIO_BUTTON,
    R.MENU,
    R.MENU_ITEM,
    R.CHECK_MENU_ITEM,
    R.RADIO_MENU_ITEM,
    R.PAGE_TAB,
    R.COMBO_BOX,
    R.LIST_ITEM,
    R.ENTRY,
]
TYPED = {R.ENTRY, R.COMBO_BOX}
ALIKE = str.maketrans("ıüöşçzdbgwq", "iuoscstpkvk", "ğ")


def sound(text):
    text = text.replace("İ", "i").replace("I", "ı").lower().translate(ALIKE)
    out = []
    for letter in text:
        if letter.isalnum() and (not out or out[-1] != letter):
            out.append(letter)
    return "".join(out)


def children(node):
    for i in range(min(node.get_child_count(), 400)):
        child = node.get_child_at_index(i)
        if child:
            yield child


def active_window():
    for app in children(Atspi.get_desktop(0)):
        try:
            if app.get_name() in ("gnome-shell", "opensky", "Opensky"):
                continue
            for window in children(app):
                if window.get_state_set().contains(S.ACTIVE):
                    return app, window
        except Exception:
            continue
    return None, None


class Cached:
    """One control from the list that GTK keeps, reached without a tree walk."""

    def __init__(self, bus, item):
        self.bus = bus
        self.owner, self.path = item[0]
        self.name, self.role = item[6], item[7]

    def call(self, interface, method, args=None):
        return self.bus.call_sync(
            self.owner,
            self.path,
            "org.a11y.atspi." + interface,
            method,
            args,
            None,
            0,
            300,
        ).unpack()

    def get_name(self):
        return self.name

    def get_role(self):
        return Atspi.Role(self.role)

    def get_role_name(self):
        return Atspi.role_get_name(self.get_role())

    def fresh_name(self):
        name = GLib.Variant("(ss)", ("org.a11y.atspi.Accessible", "Name"))
        return self.bus.call_sync(
            self.owner,
            self.path,
            "org.freedesktop.DBus.Properties",
            "Get",
            name,
            None,
            0,
            300,
        ).unpack()[0]

    def usable(self):
        low = self.call("Accessible", "GetState")[0][0]
        return all(low >> int(state) & 1 for state in (S.SHOWING, S.SENSITIVE))

    def press(self):
        if self.get_role() in TYPED:
            return self.call("Component", "GrabFocus")[0]
        # GTK answers yes to selecting a list row without doing it, so only a
        # real action counts. Without one, DoAction fails and the AI takes over.
        first = GLib.Variant("(i)", (0,))
        return self.call("Action", "DoAction", first)[0]


def cached(app):
    """Everything a GTK app shows, in one answer. None if it keeps no list."""
    address = (
        Gio.bus_get_sync(Gio.BusType.SESSION)
        .call_sync(
            "org.a11y.Bus",
            "/org/a11y/bus",
            "org.a11y.Bus",
            "GetAddress",
            None,
            None,
            0,
            300,
        )
        .unpack()[0]
    )
    flags = Gio.DBusConnectionFlags
    bus = Gio.DBusConnection.new_for_address_sync(
        address,
        flags.AUTHENTICATION_CLIENT | flags.MESSAGE_BUS_CONNECTION,
        None,
        None,
    )
    pid = app.get_process_id()
    root = "/org/a11y/atspi/accessible/root"
    apps = bus.call_sync(
        "org.a11y.atspi.Registry",
        root,
        "org.a11y.atspi.Accessible",
        "GetChildren",
        None,
        None,
        0,
        300,
    ).unpack()[0]
    for owner, _ in apps:
        name = GLib.Variant("(s)", (owner,))
        try:
            found = bus.call_sync(
                "org.freedesktop.DBus",
                "/org/freedesktop/DBus",
                "org.freedesktop.DBus",
                "GetConnectionUnixProcessID",
                name,
                None,
                0,
                300,
            ).unpack()[0]
            if found != pid:
                continue
            items = bus.call_sync(
                owner,
                "/org/a11y/atspi/cache",
                "org.a11y.atspi.Cache",
                "GetItems",
                None,
                None,
                0,
                800,
            ).unpack()[0]
        except GLib.Error:
            continue
        wanted = {int(role) for role in ROLES}
        return [
            Cached(bus, item)
            for item in items
            if len(item) == 10 and item[7] in wanted
        ]


def controls(app, window, deadline):
    collection = window.get_collection_iface()
    if collection:
        rule = Atspi.MatchRule.new(
            Atspi.StateSet.new([S.SHOWING, S.VISIBLE]),
            Atspi.CollectionMatchType.ALL,
            None,
            Atspi.CollectionMatchType.NONE,
            ROLES,
            Atspi.CollectionMatchType.ANY,
            None,
            Atspi.CollectionMatchType.NONE,
            False,
        )
        order = Atspi.CollectionSortOrder.CANONICAL
        yield from collection.get_matches(rule, order, 1500, True)
        return
    # A second window of the same app can hold a control with this name.
    showing = [
        each
        for each in children(app)
        if each.get_state_set().contains(S.SHOWING)
    ]
    known = cached(app) if len(showing) == 1 else None
    if known:
        yield from known
        return
    waiting = [window]
    while waiting and time.monotonic() < deadline:
        node = waiting.pop(0)
        try:
            if not node.get_state_set().contains(S.SHOWING):
                continue
            if node.get_role() in ROLES:
                yield node
            waiting.extend(children(node))
        except Exception:
            continue
    if waiting:
        # An unfinished search can't know that a name is the only one.
        raise TimeoutError


def usable(node):
    if isinstance(node, Cached):
        return node.usable()
    states = node.get_state_set()
    return states.contains(S.SHOWING) and states.contains(S.SENSITIVE)


def find(names):
    wanted = [sound(name) for name in names]
    app, window = active_window()
    if not window:
        return None
    exact, starts = [], []
    for node in controls(app, window, time.monotonic() + 0.6):
        heard = sound(node.get_name() or "")
        if not heard:
            continue
        same = heard in wanted
        if not same and not any(
            len(name) > 3 and heard.startswith(name) for name in wanted
        ):
            continue
        if usable(node):
            (exact if same else starts).append(node)
    found = exact or starts
    return found[0] if len(found) == 1 else None


def press(node):
    if isinstance(node, Cached):
        return node.press()
    if node.get_role() in TYPED:
        component = node.get_component_iface()
        return bool(component and component.grab_focus())
    action = node.get_action_iface()
    return bool(action and action.get_n_actions() and action.do_action(0))


def main():
    names = json.loads(sys.stdin.readline())["names"]
    Atspi.init()
    Atspi.set_timeout(300, 300)
    node = find(names)
    if not node:
        return 3
    name = node.get_name()
    print(json.dumps({"name": name, "role": node.get_role_name()}), flush=True)
    if sys.stdin.readline().strip() != "press":
        return 4
    try:
        now = node.fresh_name() if isinstance(node, Cached) else node.get_name()
        if now != name or not usable(node):
            return 5
        return 0 if press(node) else 6
    except GLib.Error:
        return 6


sys.exit(main())
