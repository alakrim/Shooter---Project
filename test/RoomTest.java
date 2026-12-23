package game.ashline.ridge;

import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;

// The phone's room on a computer: what the page would say comes in line by
// line, what the room answers goes out the same way. See room.test.js.
public final class RoomTest {
    public static void main(String[] args) throws Exception {
        Path base = Paths.get(args[0]);
        PrintStream out = new PrintStream(new FileOutputStream(FileDescriptor.out), true, "UTF-8");
        Room room = new Room(path -> new FileInputStream(base.resolve(path).toFile()), word -> { synchronized (out) { out.println(word); } });
        BufferedReader in = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8));
        for (String l; (l = in.readLine()) != null; ) {
            if (l.equals("host")) room.host((Inet4Address)InetAddress.getByName("127.0.0.1"));
            else if (l.startsWith("join ")) room.join(l.substring(5), null);
            else if (l.equals("admit")) room.admit();
            else if (l.equals("refuse")) room.refuse();
            else if (l.startsWith("data ")) room.send(l.substring(5));
            else if (l.equals("close")) room.close();
        }
    }
}
