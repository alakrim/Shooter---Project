package game.ashline.ridge;

import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.*;
import java.util.concurrent.*;
import java.util.function.Consumer;
import java.util.regex.Pattern;

// One room for two on the same network, which needs no internet. The phone that opens it serves the game
// itself, so the other device needs nothing but a browser; another phone with
// the app can knock as well. The words are those of src/link.js, and server.js
// does the same on a computer. Nothing leaves the local network, and nobody is
// in before the host has said so.
final class Room implements Closeable {
    interface Files { InputStream open(String path) throws IOException; }
    // Android has more than one network at a time and has to be told which.
    interface Road { void take(Socket socket, InetAddress to); }

    static final int PORT = 8080;
    // How long nobody has to say anything: whoever takes a call says nothing for a
    // while. The page gives up much sooner when the other one is really gone.
    private static final int LARGEST = 1 << 18, CROWD = 40, SILENCE = 660000;
    private static final Pattern PATH = Pattern.compile("([\\w-]+/)*[\\w-][\\w.-]*");
    private static final Pattern NUMBERS = Pattern.compile("\\d{1,3}(\\.\\d{1,3}){3}(:\\d{1,5})?");
    private static final Map<String, String> KINDS = new HashMap<>();
    static {
        String[] kinds = {"html", "text/html; charset=utf-8", "css", "text/css; charset=utf-8", "js", "text/javascript; charset=utf-8",
            "json", "application/json", "txt", "text/plain; charset=utf-8", "woff", "font/woff", "woff2", "font/woff2", "ogg", "audio/ogg",
            "bin", "application/octet-stream", "svg", "image/svg+xml", "webp", "image/webp", "jpg", "image/jpeg", "png", "image/png"};
        for (int i = 0; i < kinds.length; i += 2) KINDS.put(kinds[i], kinds[i + 1]);
    }
    private final Files files;
    private final Consumer<String> say;
    private final Set<Socket> sockets = Collections.newSetFromMap(new ConcurrentHashMap<>());
    private volatile ServerSocket door;
    private volatile boolean closed;
    // The one who stands outside, and the one who is in.
    private Peer waiting, guest;

    Room(Files files, Consumer<String> say) {
        this.files = files;
        this.say = say;
    }

    static String kind(String path) {
        return KINDS.get(path.substring(path.lastIndexOf('.') + 1));
    }

    // Addresses other devices in the house can reach. A hotspot of our own comes
    // first: whoever turned it on did so for this. Never the mobile network.
    static List<Inet4Address> addresses() throws SocketException {
        List<Inet4Address> own = new ArrayList<>(), other = new ArrayList<>();
        for (NetworkInterface card : Collections.list(NetworkInterface.getNetworkInterfaces())) {
            String name = card.getName();
            if (!card.isUp() || card.isLoopback() || !name.matches("(wlan|swlan|ap|softap|wifi|eth|en|usb|rndis|bridge).*")) continue;
            for (InetAddress a : Collections.list(card.getInetAddresses()))
                if (a instanceof Inet4Address && a.isSiteLocalAddress()) (name.matches("(swlan|ap|softap).*") ? own : other).add((Inet4Address)a);
        }
        own.addAll(other);
        return own;
    }

    private void thread(String name, Runnable work) {
        Thread t = new Thread(work, "Ashline" + name);
        t.setDaemon(true);
        t.start();
    }

    // --- the one who opens the door

    void host(Inet4Address at) {
        thread("Door", () -> {
            try {
                ServerSocket server = null;
                for (int port : new int[]{PORT, 8081, 8088, 8888, 0}) {
                    server = new ServerSocket();
                    server.setReuseAddress(true);
                    try {
                        server.bind(new InetSocketAddress(at, port), 16);
                        break;
                    } catch (BindException taken) {
                        server.close();
                        if (port == 0) throw taken;
                    }
                }
                door = server;
                if (closed) { server.close(); return; }
                say.accept("door " + at.getHostAddress() + ":" + server.getLocalPort());
                while (!closed) {
                    Socket s = server.accept();
                    if (sockets.size() >= CROWD) { s.close(); continue; }
                    sockets.add(s);
                    thread("Visitor", () -> {
                        try {
                            serve(s);
                        } catch (IOException | RuntimeException gone) {
                            // Whoever hangs up in the middle of it is simply gone.
                        } finally {
                            sockets.remove(s);
                            quietly(s);
                        }
                    });
                }
            } catch (IOException stopped) {
                end("closed");
            }
        });
    }

    private void serve(Socket s) throws IOException {
        s.setTcpNoDelay(true);
        s.setSoTimeout(20000);
        InputStream in = new BufferedInputStream(s.getInputStream(), 16384);
        OutputStream out = new BufferedOutputStream(s.getOutputStream(), 32768);
        while (!closed) {
            String first = line(in);
            if (first == null) return;
            String[] ask = first.split(" ");
            Map<String, String> head = headers(in);
            if (ask.length != 3 || !ask[2].startsWith("HTTP/1.") || !(ask[0].equals("GET") || ask[0].equals("HEAD"))) {
                plain(out, "405 Method Not Allowed", null);
                return;
            }
            // Only by its number: a name could belong to somebody else's page.
            String host = head.getOrDefault("host", "");
            if (!NUMBERS.matcher(host).matches()) { plain(out, "403 Forbidden", null); return; }
            String path = ask[1].split("\\?", 2)[0];
            if (path.equals("/room")) { shake(s, in, out, head, host); return; }
            path = path.isEmpty() ? "" : path.substring(1);
            if (path.isEmpty()) path = "index.html";
            file(out, path, ask[0].equals("HEAD"));
            if ("close".equalsIgnoreCase(head.get("connection"))) return;
        }
    }

    private void file(OutputStream out, String path, boolean only) throws IOException {
        String kind = kind(path);
        InputStream from = null;
        if (kind != null && !path.contains("..") && PATH.matcher(path).matches())
            try { from = files.open(path); } catch (IOException missing) { /* answered below */ }
        if (from == null) { plain(out, "404 Not Found", null); return; }
        try (InputStream body = from) {
            boolean page = path.equals("index.html");
            if (page) {
                String text = new String(all(body), StandardCharsets.UTF_8).replaceFirst("<head>", "<head><meta name=\"coop\" content=\"guest\">");
                byte[] bytes = text.getBytes(StandardCharsets.UTF_8);
                head(out, "200 OK", kind, "no-store", "Content-Length: " + bytes.length);
                if (!only) out.write(bytes);
            } else {
                head(out, "200 OK", kind, "max-age=600", "Transfer-Encoding: chunked");
                byte[] some = new byte[32768];
                for (int n; !only && (n = body.read(some)) != -1; ) {
                    if (n == 0) continue;
                    ascii(out, Integer.toHexString(n) + "\r\n");
                    out.write(some, 0, n);
                    ascii(out, "\r\n");
                }
                if (!only) ascii(out, "0\r\n\r\n");
            }
        }
        out.flush();
    }

    private static void plain(OutputStream out, String status, String extra) throws IOException {
        head(out, status, "text/plain", "no-store", "Content-Length: 0" + (extra == null ? "" : "\r\n" + extra));
        out.flush();
    }
    private static void head(OutputStream out, String status, String kind, String keep, String more) throws IOException {
        ascii(out, "HTTP/1.1 " + status + "\r\nContent-Type: " + kind + "\r\nCache-Control: " + keep + "\r\nX-Content-Type-Options: nosniff\r\n" + more + "\r\n\r\n");
    }
    private static void ascii(OutputStream out, String text) throws IOException {
        out.write(text.getBytes(StandardCharsets.ISO_8859_1));
    }
    private static byte[] all(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] some = new byte[16384];
        for (int n; (n = in.read(some)) != -1; ) out.write(some, 0, n);
        return out.toByteArray();
    }
    private static String line(InputStream in) throws IOException {
        StringBuilder text = new StringBuilder();
        for (int c; (c = in.read()) != -1; ) {
            if (c == '\n') return text.toString();
            if (c != '\r') text.append((char)c);
            if (text.length() > 8192) throw new IOException("Line too long");
        }
        return null;
    }
    private static Map<String, String> headers(InputStream in) throws IOException {
        Map<String, String> head = new HashMap<>();
        for (String l; (l = line(in)) != null && !l.isEmpty(); ) {
            int i = l.indexOf(':');
            if (i > 0) head.put(l.substring(0, i).trim().toLowerCase(Locale.ROOT), l.substring(i + 1).trim());
            if (head.size() > 80) throw new IOException("Too many headers");
        }
        return head;
    }

    private static String answer(String key) throws IOException {
        try {
            byte[] sum = MessageDigest.getInstance("SHA-1").digest((key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").getBytes(StandardCharsets.ISO_8859_1));
            return Base64.getEncoder().encodeToString(sum);
        } catch (java.security.NoSuchAlgorithmException never) {
            throw new IOException(never);
        }
    }

    private void shake(Socket s, InputStream in, OutputStream out, Map<String, String> head, String host) throws IOException {
        String key = head.get("sec-websocket-key"), origin = head.get("origin");
        // Only our own page may knock, or the app, which has no page.
        if (key == null || !"websocket".equalsIgnoreCase(head.get("upgrade")) || (origin != null && !origin.equals("http://" + host))) {
            plain(out, "403 Forbidden", null);
            return;
        }
        ascii(out, "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + answer(key) + "\r\n\r\n");
        out.flush();
        s.setSoTimeout(SILENCE);
        Peer peer = new Peer(s, in, out, false);
        try {
            for (String text; (text = peer.read()) != null; ) heard(peer, text);
        } finally {
            peer.end();
            boolean was, stood;
            synchronized (this) {
                was = guest == peer;
                stood = waiting == peer;
                if (stood) waiting = null;
            }
            if (was) end("closed");
            else if (stood) say.accept("away");
        }
    }

    private void heard(Peer peer, String text) {
        synchronized (this) {
            if (peer != guest) {
                if (peer == waiting) return;
                if (!text.equals("knock") || waiting != null || guest != null) {
                    peer.send("busy");
                    return;
                }
                waiting = peer;
            }
        }
        say.accept(peer == guest ? "data " + text : "knock");
    }

    // Whether somebody could still come in, or stands outside already.
    synchronized boolean idle() { return !closed && door != null && guest == null && waiting == null; }

    void admit() {
        synchronized (this) {
            if (waiting == null) return;
            guest = waiting;
            waiting = null;
            guest.send("open");
        }
        say.accept("open");
    }
    void refuse() {
        synchronized (this) {
            if (waiting == null) return;
            waiting.send("closed");
            waiting = null;
        }
    }

    // --- the one who knocks, from the app

    void join(String address, Road road) {
        thread("Knock", () -> {
            Socket s = new Socket();
            Peer peer = null;
            String why = "closed";
            try {
                if (!NUMBERS.matcher(address).matches()) throw new IOException("Not an address");
                String[] part = address.split(":");
                InetAddress to = InetAddress.getByName(part[0]);
                if (!to.isSiteLocalAddress() && !to.isLoopbackAddress()) throw new IOException("Not on this network");
                sockets.add(s);
                if (road != null) road.take(s, to);
                s.connect(new InetSocketAddress(to, part.length > 1 ? Integer.parseInt(part[1]) : PORT), 6000);
                s.setTcpNoDelay(true);
                s.setSoTimeout(8000);
                InputStream in = new BufferedInputStream(s.getInputStream(), 16384);
                OutputStream out = new BufferedOutputStream(s.getOutputStream(), 32768);
                byte[] nonce = new byte[16];
                new SecureRandom().nextBytes(nonce);
                String key = Base64.getEncoder().encodeToString(nonce);
                ascii(out, "GET /room HTTP/1.1\r\nHost: " + address + "\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: " + key + "\r\n\r\n");
                out.flush();
                String first = line(in);
                if (first == null || !first.startsWith("HTTP/1.1 101") || !answer(key).equals(headers(in).get("sec-websocket-accept")))
                    throw new IOException("No room there");
                peer = new Peer(s, in, out, true);
                peer.send("knock");
                // As long as it takes the host to look at the screen.
                s.setSoTimeout(180000);
                boolean open = false;
                for (String text; (text = peer.read()) != null; ) {
                    if (open) say.accept("data " + text);
                    else if (text.equals("open")) {
                        open = true;
                        s.setSoTimeout(SILENCE);
                        synchronized (this) { guest = peer; }
                        say.accept("open");
                    } else {
                        why = text.equals("busy") ? "busy" : "closed";
                        break;
                    }
                }
            } catch (IOException | RuntimeException gone) {
                // The door is shut, or it was never there.
            } finally {
                if (peer != null) peer.end();
                sockets.remove(s);
                quietly(s);
                end(why);
            }
        });
    }

    // --- both

    void send(String text) {
        Peer to;
        synchronized (this) { to = guest; }
        if (to != null) to.send(text);
    }

    private void end(String why) {
        synchronized (this) {
            if (closed) return;
        }
        close();
        say.accept(why);
    }

    @Override public void close() {
        Peer last;
        synchronized (this) {
            if (closed) return;
            closed = true;
            last = guest;
            guest = null;
        }
        quietly(door);
        // What was said last still gets there.
        if (last != null) last.end();
        for (Socket s : sockets) if (last == null || s != last.socket) quietly(s);
    }

    private static void quietly(Closeable what) {
        try { if (what != null) what.close(); } catch (IOException ignored) { /* it is closed */ }
    }

    // One end of a WebSocket. Text only, whole messages, in order.
    private static final class Peer {
        private static final byte[] LAST = {};
        final Socket socket;
        private final DataInputStream in;
        private final OutputStream out;
        private final boolean masks;
        private final SecureRandom random = new SecureRandom();
        private final LinkedBlockingQueue<byte[]> queue = new LinkedBlockingQueue<>();
        private final java.util.concurrent.atomic.AtomicInteger load = new java.util.concurrent.atomic.AtomicInteger();

        Peer(Socket socket, InputStream in, OutputStream out, boolean masks) {
            this.socket = socket;
            this.in = new DataInputStream(in);
            this.out = out;
            this.masks = masks;
            Thread t = new Thread(this::write, "AshlineSender");
            t.setDaemon(true);
            t.start();
        }

        void send(String text) {
            byte[] f = frame(1, text.getBytes(StandardCharsets.UTF_8));
            // Two megabytes behind is not a delay any more.
            if (load.addAndGet(f.length) > 1 << 21) quietly(socket);
            else queue.add(f);
        }
        void end() {
            queue.add(LAST);
        }

        private byte[] frame(int kind, byte[] body) {
            int n = body.length, more = n < 126 ? 0 : n < 65536 ? 2 : 8;
            byte[] f = new byte[2 + more + (masks ? 4 : 0) + n];
            f[0] = (byte)(0x80 | kind);
            f[1] = (byte)((masks ? 0x80 : 0) | (more == 0 ? n : more == 2 ? 126 : 127));
            for (int i = 0; i < more; i++) f[2 + i] = (byte)((long)n >>> (8 * (more - 1 - i)));
            int at = 2 + more;
            if (masks) {
                byte[] key = new byte[4];
                random.nextBytes(key);
                System.arraycopy(key, 0, f, at, 4);
                at += 4;
                for (int i = 0; i < n; i++) f[at + i] = (byte)(body[i] ^ key[i & 3]);
            } else System.arraycopy(body, 0, f, at, n);
            return f;
        }

        private void write() {
            try {
                for (byte[] f; (f = queue.take()) != LAST; ) {
                    out.write(f);
                    if ((f[0] & 15) == 1) load.addAndGet(-f.length);
                    if (queue.isEmpty()) out.flush();
                }
                out.write(frame(8, new byte[]{3, (byte)232}));
                out.flush();
                Thread.sleep(200);
            } catch (IOException | InterruptedException gone) {
                // The reader notices as well.
            }
            quietly(socket);
        }

        // The next message, or nothing once the other side is gone.
        String read() throws IOException {
            ByteArrayOutputStream whole = null;
            while (true) {
                int a = in.read();
                if (a == -1) return null;
                int b = in.readUnsignedByte(), kind = a & 15;
                long n = b & 127;
                if (n == 126) n = in.readUnsignedShort();
                else if (n == 127) n = in.readLong();
                if ((a & 0x70) != 0 || n < 0 || n > LARGEST || ((b & 128) == 0) != masks) throw new IOException("Not a frame");
                byte[] key = new byte[4];
                if ((b & 128) != 0) in.readFully(key);
                byte[] body = new byte[(int)n];
                in.readFully(body);
                if ((b & 128) != 0) for (int i = 0; i < body.length; i++) body[i] ^= key[i & 3];
                if (kind == 8) return null;
                if (kind == 9) { queue.add(frame(10, body)); continue; }
                if (kind == 10) continue;
                if ((kind == 0) == (whole == null) || kind > 1) throw new IOException("Not text");
                if (whole == null) whole = new ByteArrayOutputStream(body.length);
                whole.write(body, 0, body.length);
                if (whole.size() > LARGEST) throw new IOException("Too long");
                if ((a & 128) != 0) return new String(whole.toByteArray(), StandardCharsets.UTF_8);
            }
        }
    }
}
