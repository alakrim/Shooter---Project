package game.ashline.ridge;

import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.function.Consumer;

// Direct two-phone transport for a trusted private Wi-Fi network. No discovery
// broadcasts or third-party rendezvous. Only the host opens a listening socket.
final class LanRoom implements Closeable {
    private static final String ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    private static final int PORT = 38471;
    private static final int MAX_FRAME = 65536;
    private final Inet4Address local;
    private final Consumer<String> callback;
    private final ArrayBlockingQueue<String> pending = new ArrayBlockingQueue<>(12);
    private volatile ServerSocket listener;
    private volatile Socket socket;
    private volatile boolean closed;
    private volatile Thread writer;

    LanRoom(Inet4Address local, Consumer<String> callback) {
        this.local = local;
        this.callback = callback;
    }

    // 26 address bits and a fresh 24-bit room identifier. This is a pairing
    // convenience, not encryption. No public destination can be represented.
    static String roomCode(Inet4Address local) throws IOException {
        if (!local.isSiteLocalAddress()) throw new IOException("Private IPv4 required");
        byte[] address = local.getAddress();
        long prefix = address[0] == 10 ? 0 : (address[0] & 255) == 172 ? 1 : 2;
        long value = prefix;
        for (int i = 1; i < 4; i++) value = (value << 8) | (address[i] & 255);
        value = (value << 24) | new SecureRandom().nextInt(1 << 24);
        StringBuilder out = new StringBuilder();
        for (int i = 0; i < 10; i++, value >>>= 5) out.append(ALPHABET.charAt((int)(value & 31)));
        return out.reverse().toString();
    }

    static Inet4Address address(String code) throws IOException {
        if (code.length() != 10) throw new IOException("Invalid code");
        long value = 0;
        for (int i = 0; i < 10; i++) {
            int digit = ALPHABET.indexOf(code.charAt(i));
            if (digit < 0) throw new IOException("Invalid code");
            value = (value << 5) | digit;
        }
        int prefix = (int)(value >>> 48);
        if (prefix > 2) throw new IOException("Invalid network");
        byte[] bytes = {(byte)(prefix == 0 ? 10 : prefix == 1 ? 172 : 192),
            (byte)(value >>> 40), (byte)(value >>> 32), (byte)(value >>> 24)};
        Inet4Address ip = (Inet4Address)InetAddress.getByAddress(bytes);
        if (!ip.isSiteLocalAddress()) throw new IOException("Invalid address");
        return ip;
    }

    void open(String joinCode) {
        new Thread(() -> {
            try {
                if (closed) return;
                if (joinCode == null) listen();
                else join(joinCode);
                if (closed) return;
                socket.setSoTimeout(15000);
                socket.setTcpNoDelay(true);
                DataInputStream in = new DataInputStream(new BufferedInputStream(socket.getInputStream()));
                DataOutputStream out = new DataOutputStream(new BufferedOutputStream(socket.getOutputStream()));
                writer = new Thread(() -> writeFrames(out), "AshlineSender");
                writer.start();
                callback.accept("open");
                while (!closed) callback.accept("data " + readFrame(in, MAX_FRAME));
            } catch (IOException stopped) {
                // Both explicit cancellation and a disconnected peer unblock read().
            } finally {
                close();
                callback.accept("closed");
            }
        }, "AshlineRoom").start();
    }

    private void listen() throws IOException {
        String code = roomCode(local);
        ServerSocket server = new ServerSocket();
        listener = server;
        if (closed) return;
        server.setReuseAddress(true);
        server.bind(new InetSocketAddress(local, PORT), 2);
        callback.accept("code " + code);
        long end = System.nanoTime() + 120000000000L;
        while (!closed && System.nanoTime() < end) {
            server.setSoTimeout(Math.max(1, (int)((end - System.nanoTime()) / 1000000)));
            Socket candidate = server.accept();
            socket = candidate;
            if (closed) return;
            try {
                candidate.setSoTimeout(3000);
                if (candidate.getInetAddress().isSiteLocalAddress() &&
                        ("ASH2 " + code).equals(readFrame(new DataInputStream(candidate.getInputStream()), 32))) {
                    writeFrame(new DataOutputStream(candidate.getOutputStream()), "ASH2 OK");
                    server.close();
                    return;
                }
            } catch (IOException badHandshake) {
                // An invalid join attempt does not consume a waiting room.
            }
            candidate.close();
        }
        throw new SocketTimeoutException();
    }

    private void join(String code) throws IOException {
        Inet4Address peer = address(code);
        Socket client = new Socket();
        socket = client;
        if (closed) return;
        client.bind(new InetSocketAddress(local, 0));
        client.connect(new InetSocketAddress(peer, PORT), 5000);
        client.setSoTimeout(4000);
        writeFrame(new DataOutputStream(client.getOutputStream()), "ASH2 " + code);
        if (!"ASH2 OK".equals(readFrame(new DataInputStream(client.getInputStream()), 16)))
            throw new IOException("Incompatible room");
    }

    private static String readFrame(DataInputStream in, int max) throws IOException {
        int n = in.readInt();
        if (n < 1 || n > max) throw new IOException("Frame outside bounds");
        byte[] buf = new byte[n];
        in.readFully(buf);
        return new String(buf, StandardCharsets.UTF_8);
    }

    private static void writeFrame(DataOutputStream out, String frame) throws IOException {
        byte[] bytes = frame.getBytes(StandardCharsets.UTF_8);
        out.writeInt(bytes.length);
        out.write(bytes);
        out.flush();
    }

    void send(String message) {
        if (!closed && !pending.offer(message)) close();
    }

    void finish(String message) {
        send(message);
        send("");
    }

    private void writeFrames(DataOutputStream out) {
        try {
            while (!closed) {
                String value = pending.take();
                if (value.isEmpty()) { close(); return; }
                writeFrame(out, value);
            }
        } catch (IOException | InterruptedException stopped) {
            close();
        }
    }

    @Override public void close() {
        closed = true;
        if (writer != null) writer.interrupt();
        try { if (listener != null) listener.close(); } catch (IOException ignored) {}
        try { if (socket != null) socket.close(); } catch (IOException ignored) {}
    }
}
