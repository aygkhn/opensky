"""Print a startup token for one program that Opensky is about to open.

GNOME keeps a program that is already running behind the window in use, unless
the request to open it carries such a token. It says nothing but the time.
"""

import os
import sys

os.environ["GDK_BACKEND"] = "x11"
import gi

gi.require_version("Gdk", "3.0")
gi.require_version("GdkX11", "3.0")
from gi.repository import Gdk, GdkX11, Gio

display = Gdk.Display.get_default()
if not display:
    sys.exit(1)
attributes = Gdk.WindowAttr()
attributes.window_type = Gdk.WindowType.TEMP
attributes.wclass = Gdk.WindowWindowClass.INPUT_OUTPUT
attributes.width = attributes.height = 1
attributes.event_mask = Gdk.EventMask.PROPERTY_CHANGE_MASK
window = Gdk.Window.new(
    display.get_default_screen().get_root_window(), attributes, 0
)
context = display.get_app_launch_context()
context.set_timestamp(GdkX11.x11_get_server_time(window))
program = Gio.AppInfo.create_from_commandline(
    "opensky-open", "Opensky", Gio.AppInfoCreateFlags.SUPPORTS_STARTUP_NOTIFICATION
)
print(context.get_startup_notify_id(program, []))
display.sync()
