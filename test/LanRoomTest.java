package game.ashline.ridge;

import java.io.IOException;
import java.net.*;
import java.util.concurrent.*;
import java.util.Collections;

public final class LanRoomTest {
    private static String next(BlockingQueue<String> q, String prefix) throws Exception {
        String result = q.poll(8, TimeUnit.SECONDS);
        if (result == null || !result.startsWith(prefix))
            throw new AssertionError("Expected " + prefix + " but received " + result);
        return result;
    }

    public static void main(String[] args) throws Exception {
        for (String address : new String[]{"10.2.240.1", "172.20.128.11", "192.168.11.205"}) {
            Inet4Address ip = (Inet4Address)InetAddress.getByName(address);
            if (!LanRoom.address(LanRoom.roomCode(ip)).equals(ip)) throw new AssertionError("Code roundtrip");
        }
        try {
            LanRoom.address("ZZZZZZZZZZ");
            throw new AssertionError("Invalid address accepted");
        } catch (IOException expected) {}
        Inet4Address local = null;
        for (NetworkInterface nic : Collections.list(NetworkInterface.getNetworkInterfaces()))
            for (InetAddress ip : Collections.list(nic.getInetAddresses()))
                if (ip instanceof Inet4Address && ip.isSiteLocalAddress()) local = (Inet4Address)ip;
        if (local == null) throw new AssertionError("This test needs a private IPv4 interface");
        BlockingQueue<String> h = new LinkedBlockingQueue<>(), g = new LinkedBlockingQueue<>();
        try (LanRoom host = new LanRoom(local, h::offer); LanRoom guest = new LanRoom(local,g::offer)) {
            host.open(null);
            String code = next(h, "code ").substring(5);
            try (LanRoom wrong = new LanRoom(local, g::offer)) {
                wrong.open(code.substring(0,9) + (code.endsWith("A") ? "B" : "A"));
                next(g, "closed");
            }
            guest.open(code);
            next(h, "open");
            next(g, "open");
            String payload = "x".repeat(16000);
            for (int i = 0; i < 50; i++) {
                guest.send("input"+i);
                next(h, "data input"+i);
                host.send(payload+i);
                next(g, "data "+payload+i);
            }
            host.close();
            next(g, "closed");
        }
        System.out.println("LAN transport passed private IPv4 code validation, wrong code rejection, pairing, 50 bidirectional exchanges and disconnect");
    }
}
