package com.paytrack.wallet;

public class UserContextHolder {

    private static final ThreadLocal<String> userId = new ThreadLocal<>();
    private static final ThreadLocal<String> kycStatus = new ThreadLocal<>();

    public static void setUserId(String uid) {
        userId.set(uid);
    }

    public static String getUserId() {
        return userId.get();
    }

    public static void setKycStatus(String status) {
        kycStatus.set(status);
    }

    public static String getKycStatus() {
        return kycStatus.get();
    }

    public static void clear() {
        userId.remove();
        kycStatus.remove();
    }
}
