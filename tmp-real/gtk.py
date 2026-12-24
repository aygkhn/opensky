import sys, gi
gi.require_version("Gtk", "3.0")
from gi.repository import Gtk, GLib
w = Gtk.Window(title="Target"); v = Gtk.TextView(); w.add(v); w.set_default_size(500, 300); b = v.get_buffer()
def line(ch, _):
    c = ch.readline()
    if c.startswith("read"): print(b.get_text(b.get_start_iter(), b.get_end_iter(), True).replace("\n", "\\n"), flush=True)
    if c.startswith("clear"): b.set_text(""); print("ok", flush=True)
    return True
GLib.io_add_watch(sys.stdin, GLib.IO_IN, line); w.show_all(); print("up", flush=True); Gtk.main()
