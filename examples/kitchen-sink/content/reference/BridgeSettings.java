package com.example.lantern;

/** Settings of the bridge. */
public class BridgeSettings {
    private static final int LIMIT = 50;

    /** Port of the web page. */
    private int port = 8080;

    /** Address of the {@code MQTT} broker. */
    @NotNull
    private String broker;

    /** Rooms that the bridge serves. */
    private List<String> rooms = List.of("hall", "kitchen");

    public int getPort() {
        return port;
    }
}
