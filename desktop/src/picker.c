// Linux only. Build with cc -O2 src/picker.c -o out/picker -lX11.
// This helper lives only for one selection. Closing its display releases all grabs.
#include <X11/Xlib.h>
#include <X11/Xutil.h>
#include <X11/keysym.h>
#include <errno.h>
#include <poll.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

// A transparent center keeps the target visible. The X cursor does not appear
// in XGetImage, so the preview cannot feed back into subsequent samples.
static Cursor ring(Display *display, Window root) {
    unsigned char shape[32][4] = {{0}}, mask[32][4] = {{0}};
    for (int y = 0; y < 32; y++) {
        for (int x = 0; x < 32; x++) {
            int r2 = (x - 15) * (x - 15) + (y - 15) * (y - 15);
            int tick = (x == 15 || y == 15) && r2 >= 4 && r2 <= 36;
            if ((r2 >= 64 && r2 <= 225) || tick)
                mask[y][x / 8] |= 1u << (x % 8);
            if (r2 >= 81 && r2 <= 196)
                shape[y][x / 8] |= 1u << (x % 8);
        }
    }
    Pixmap pixels = XCreateBitmapFromData(display, root, (char *)shape, 32, 32);
    Pixmap alpha = XCreateBitmapFromData(display, root, (char *)mask, 32, 32);
    XColor fg = {0}, bg = {.red = 65535, .green = 65535, .blue = 65535};
    Cursor cursor = XCreatePixmapCursor(display, pixels, alpha, &fg, &bg, 15, 15);
    XFreePixmap(display, pixels);
    XFreePixmap(display, alpha);
    return cursor;
}

static int sample(Display *display, Window root, Cursor cursor, int x, int y,
                  int final, int *previous) {
    XImage *image = XGetImage(display, root, x, y, 1, 1, AllPlanes, ZPixmap);
    if (!image) return 0;
    XColor color = {.pixel = XGetPixel(image, 0, 0)};
    XDestroyImage(image);
    if (!XQueryColor(display, DefaultColormap(display, DefaultScreen(display)), &color))
        return 0;
    int r = color.red >> 8, g = color.green >> 8, b = color.blue >> 8;
    int rgb = (r << 16) | (g << 8) | b;
    if (!final && *previous == rgb) return 1;
    *previous = rgb;

    if (!final) {
        unsigned short contrast = (299 * r + 587 * g + 114 * b >= 128000) ? 0 : 65535;
        XColor outline = {.red = contrast, .green = contrast, .blue = contrast};
        XRecolorCursor(display, cursor, &color, &outline);
        XFlush(display);
    }
    printf("%c#%06x\n", final ? '=' : '~', (unsigned)rgb);
    fflush(stdout);
    return 1;
}

static int pick(Display *display) {
    Window root = DefaultRootWindow(display);
    Cursor cursor = ring(display, root);
    KeyCode escape = XKeysymToKeycode(display, XK_Escape);
    if (!escape) return 1;
    // Register just Escape, including common lock-key variants. Other keys
    // stay with the focused application. No keyboard event stream is selected.
    unsigned locks[] = {0, LockMask, Mod2Mask, LockMask | Mod2Mask};
    for (unsigned i = 0; i < sizeof(locks) / sizeof(*locks); i++)
        XGrabKey(display, escape, locks[i], root, False, GrabModeAsync, GrabModeAsync);

    if (XGrabPointer(display, root, False, ButtonPressMask | ButtonReleaseMask,
            GrabModeAsync, GrabModeAsync, None, cursor, CurrentTime) != GrabSuccess)
        return 1;

    struct pollfd wait_for[] = {
        {.fd = ConnectionNumber(display), .events = POLLIN},
        // The parent keeps stdin open until cancellation or exit.
        {.fd = STDIN_FILENO, .events = POLLIN}
    };
    int previous = -1, last_x = -1, last_y = -1;
    for (;;) {
        while (XPending(display)) {
            XEvent event;
            XNextEvent(display, &event);
            if (event.type == KeyPress && event.xkey.keycode == escape) return 0;
            if (event.type != ButtonRelease) continue;
            XButtonEvent button = event.xbutton;
            if (button.button == Button3 || button.button == Button2) return 0;
            if (button.button == Button1) {
                if (!button.same_screen) return 1;
                return !sample(display, root, cursor, button.x_root, button.y_root, 1, &previous);
            }
        }

        Window root_return, child;
        int x, y, local_x, local_y;
        unsigned state;
        if (XQueryPointer(display, root, &root_return, &child, &x, &y, &local_x,
                          &local_y, &state) && (x != last_x || y != last_y)) {
            if (!sample(display, root, cursor, x, y, 0, &previous)) return 1;
            last_x = x;
            last_y = y;
        }
        if (XPending(display)) continue;
        int ready = poll(wait_for, 2, 25);
        if (ready < 0 && errno == EINTR) continue;
        if (ready < 0 || (wait_for[0].revents & (POLLERR | POLLHUP | POLLNVAL))) return 1;
        if (wait_for[1].revents) return 0;
    }
}

int main(void) {
    const char *name = getenv("DISPLAY");
    if (!name || !*name) return 1;
#ifdef PICKER_XVFB_TEST
    if (strcmp(name, ":194") || !getenv("XAUTHORITY")) return 1;
#endif
    Display *display = XOpenDisplay(name);
    if (!display) return 1;
#ifdef PICKER_XVFB_TEST
    if (DisplayWidth(display, 0) != 320 || DisplayHeight(display, 0) != 200) {
        XCloseDisplay(display);
        return 1;
    }
#endif
    int status = pick(display);
    XCloseDisplay(display);
    return status;
}
