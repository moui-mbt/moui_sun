#ifdef _WIN32

#include "windows-uia-separate-common.h"

#include <UIAutomationClient.h>
#include <exception>
#include <iostream>
#include <vector>

namespace {

struct ClientArguments {
    std::wstring ipcOut;
    DWORD serverPid = 0;
    std::wstring serverExecutable;
    HWND hostHwnd = nullptr;
    std::wstring hostHwndHex;
    std::wstring runId;
};

bool wideToUtf8String(const std::wstring &value, std::string &out) {
    return wideToUtf8(value.data(), static_cast<int>(value.size()), out);
}

bool isExecutableBasename(const std::wstring &value) {
    std::string utf8;
    if (!wideToUtf8String(value, utf8) || utf8.empty()) {
        return false;
    }
    return utf8.find_first_of("\\/") == std::string::npos &&
           pathBasename(utf8) == utf8;
}

bool parseClientArguments(
    int argc,
    wchar_t **argv,
    ClientArguments &arguments,
    std::string &error) {
    if (argc != 13) {
        error = "expected --ipc-out, --server-pid, --server-executable, "
            "--host-hwnd-decimal, --host-hwnd-hex, and --run-id";
        return false;
    }
    for (int index = 1; index < argc; index += 2) {
        const std::wstring key = argv[index];
        const std::wstring value = argv[index + 1];
        if (key == L"--ipc-out") {
            arguments.ipcOut = value;
        } else if (key == L"--server-pid") {
            std::string utf8;
            uint32_t parsedPid = 0;
            if (!wideToUtf8String(value, utf8) ||
                !parsePositiveProcessId(utf8, parsedPid)) {
                error = "invalid --server-pid";
                return false;
            }
            arguments.serverPid = parsedPid;
        } else if (key == L"--server-executable") {
            if (!isExecutableBasename(value)) {
                error = "invalid --server-executable";
                return false;
            }
            arguments.serverExecutable = value;
        } else if (key == L"--host-hwnd-decimal") {
            std::string utf8;
            uint64_t decimalValue = 0;
            if (!wideToUtf8String(value, utf8) ||
                !parseCanonicalDecimal(utf8, decimalValue) ||
                decimalValue == 0 ||
                decimalValue > static_cast<uint64_t>(
                    static_cast<uintptr_t>(~static_cast<uintptr_t>(0)))) {
                error = "invalid --host-hwnd-decimal";
                return false;
            }
            arguments.hostHwnd = reinterpret_cast<HWND>(
                static_cast<uintptr_t>(decimalValue));
        } else if (key == L"--host-hwnd-hex") {
            arguments.hostHwndHex = value;
        } else if (key == L"--run-id") {
            if (value != L"run-1" && value != L"run-2") {
                error = "invalid --run-id";
                return false;
            }
            arguments.runId = value;
        } else {
            error = "unknown client argument";
            return false;
        }
    }
    if (arguments.ipcOut.empty() || arguments.serverExecutable.empty() ||
        arguments.hostHwndHex.empty() || arguments.runId.empty()) {
        error = "all client arguments are required";
        return false;
    }
    std::string serverExecutableUtf8;
    std::string hwndHexUtf8;
    if (!wideToUtf8String(arguments.serverExecutable,
                          serverExecutableUtf8) ||
        !wideToUtf8String(arguments.hostHwndHex, hwndHexUtf8)) {
        error = "a client argument could not be converted to UTF-8";
        return false;
    }
    if (!equalsIgnoreCase(serverExecutableUtf8, kHostExecutable)) {
        error = "invalid --server-executable";
        return false;
    }
    uint64_t hwndFromDecimal =
        static_cast<uint64_t>(
            reinterpret_cast<uintptr_t>(arguments.hostHwnd));
    uint64_t hwndFromHex = 0;
    if (!parseCanonicalUint64Hex16(hwndHexUtf8, hwndFromHex) ||
        hwndFromHex != hwndFromDecimal ||
        hwndHexUtf8 != uint64ToCanonicalHex16(hwndFromDecimal)) {
        error = "host HWND decimal and 16-digit lowercase hex arguments do not match";
        return false;
    }
    if (arguments.serverPid == 0 ||
        arguments.serverPid == GetCurrentProcessId()) {
        error = "server PID is zero or matches this client process";
        return false;
    }
    return true;
}

class ComGuard {
 public:
    ComGuard() : initialized(false) {}
    ~ComGuard() { uninitialize(); }
    ComGuard(const ComGuard &) = delete;
    ComGuard &operator=(const ComGuard &) = delete;

    bool initialize(HRESULT &result) {
        result = CoInitializeEx(NULL, COINIT_APARTMENTTHREADED);
        if (result == S_OK || result == S_FALSE) {
            initialized = true;
        }
        return result == S_OK;
    }

    bool isInitialized() const { return initialized; }

    void uninitialize() {
        if (initialized) {
            CoUninitialize();
            initialized = false;
        }
    }

 private:
    bool initialized;
};

enum class ClientIpcKind { Null, String, Number, Boolean };

struct ClientIpcField {
    const char *key;
    ClientIpcKind kind;
    std::string stringValue;
    int64_t numberValue;
    bool booleanValue;
};

class ClientIpcFields {
 public:
    ClientIpcFields() {
        for (const char *key : kClientIpcKeys) {
            fields_.push_back({key, ClientIpcKind::Null, "", 0, false});
        }
    }

    void setString(const char *key, const std::string &value) {
        ClientIpcField *field = findField(key);
        if (field != NULL) {
            field->kind = ClientIpcKind::String;
            field->stringValue = value;
        }
    }

    void setNumber(const char *key, int64_t value) {
        ClientIpcField *field = findField(key);
        if (field != NULL) {
            field->kind = ClientIpcKind::Number;
            field->numberValue = value;
        }
    }

    void setBoolean(const char *key, bool value) {
        ClientIpcField *field = findField(key);
        if (field != NULL) {
            field->kind = ClientIpcKind::Boolean;
            field->booleanValue = value;
        }
    }

    void setNull(const char *key) {
        ClientIpcField *field = findField(key);
        if (field != NULL) {
            field->kind = ClientIpcKind::Null;
            field->stringValue.clear();
            field->numberValue = 0;
            field->booleanValue = false;
        }
    }

    void applyIdentity(const ClientArguments &arguments, uint32_t clientPid) {
        uint64_t hwndValue = static_cast<uint64_t>(
            reinterpret_cast<uintptr_t>(arguments.hostHwnd));
        setNumber("ipcVersion", 1);
        setString("clientExecutable", kClientExecutable);
        setNumber("clientProcessId", static_cast<int64_t>(clientPid));
        setString("serverExecutable", kHostExecutable);
        setNumber("serverProcessId", static_cast<int64_t>(arguments.serverPid));
        setString("hostHwndDecimal", uint64ToDecimal(hwndValue));
        setString("hostHwndHex", uint64ToCanonicalHex16(hwndValue));
        setBoolean("clientDistinctFromServerProcess",
                   clientPid != arguments.serverPid);
        setString("clientApi", kClientAttachmentApi);
        setBoolean("retainedProviderPointerCalls", false);
        setBoolean("serverProcessReused", false);
        setString("comApartment", "STA");
        setBoolean("enumerationAttempted", false);
        setBoolean("elementReturned", false);
    }

    std::string serialize() const {
        std::ostringstream out;
        out << "{";
        for (size_t index = 0; index < fields_.size(); index++) {
            const ClientIpcField &field = fields_[index];
            if (index > 0) {
                out << ",";
            }
            out << jsonQuote(field.key) << ":";
            switch (field.kind) {
                case ClientIpcKind::Null:
                    out << "null";
                    break;
                case ClientIpcKind::String:
                    out << jsonQuote(field.stringValue);
                    break;
                case ClientIpcKind::Number:
                    out << std::to_string(field.numberValue);
                    break;
                case ClientIpcKind::Boolean:
                    out << jsonBool(field.booleanValue);
                    break;
            }
        }
        out << "}";
        return out.str();
    }

 private:
    ClientIpcField *findField(const char *key) {
        for (ClientIpcField &field : fields_) {
            if (strcmp(field.key, key) == 0) {
                return &field;
            }
        }
        return NULL;
    }

    std::vector<ClientIpcField> fields_;
};

static std::string failureText(const std::string &detail) {
    if (detail.rfind("FAIL:", 0) == 0 && detail.size() > 5) {
        return detail;
    }
    return "FAIL: " + detail;
}

static bool writeClientIpc(const ClientArguments &arguments,
                           const ClientIpcFields &fields,
                           std::string &error) {
    return writeFileBounded(arguments.ipcOut, fields.serialize(), error);
}

static bool emitClientFailure(
    const ClientArguments &arguments,
    uint32_t clientPid,
    const std::string &coInitializeResult,
    const std::string &coCreateResult,
    const std::string &elementFromHandleHr,
    bool enumerationAttempted,
    bool elementReturned,
    const std::string &stage,
    const std::string &detail,
    const std::string &autoSetFocusQueryHr,
    const std::string &autoSetFocusBeforeHr,
    bool autoSetFocusBeforeEnabled,
    const std::string &autoSetFocusDisableHr,
    const std::string &autoSetFocusAfterHr,
    bool autoSetFocusAfterEnabled,
    bool explicitSetFocusCalled) {
    ClientIpcFields fields;
    fields.applyIdentity(arguments, clientPid);
    fields.setString("coInitializeExResult", coInitializeResult);
    fields.setString("coCreateUiaResult", coCreateResult);
    fields.setString("status", kClientIpcStatusFailed);
    fields.setString("stage", stage.empty() ? "client-process" : stage);
    fields.setString("reason", failureText(detail));
    fields.setString("elementFromHandleHr",
                     elementFromHandleHr.empty() ? "NOT_ATTEMPTED"
                                                 : elementFromHandleHr);
    fields.setBoolean("enumerationAttempted", enumerationAttempted);
    fields.setBoolean("elementReturned", elementReturned);
    fields.setString("autoSetFocusQueryHr", autoSetFocusQueryHr);
    fields.setString("autoSetFocusBeforeHr", autoSetFocusBeforeHr);
    fields.setBoolean("autoSetFocusBeforeEnabled",
                      autoSetFocusBeforeEnabled);
    fields.setString("autoSetFocusDisableHr", autoSetFocusDisableHr);
    fields.setString("autoSetFocusAfterHr", autoSetFocusAfterHr);
    fields.setBoolean("autoSetFocusAfterEnabled",
                      autoSetFocusAfterEnabled);
    fields.setBoolean("explicitSetFocusCalled",
                      explicitSetFocusCalled);
    std::string writeError;
    if (!writeClientIpc(arguments, fields, writeError)) {
        std::cerr << "client IPC write failed: " << writeError << "\n";
        return false;
    }
    return true;
}

struct ClientNodeProperties {
    std::string name;
    std::string automationId;
    int64_t controlType;
    bool enabled;
    bool focusable;
    int64_t left;
    int64_t top;
    int64_t width;
    int64_t height;
    std::string propertyGetHr;
    std::string boundingRectangleHr;
    ClientNodeProperties()
        : controlType(-1),
          enabled(false),
          focusable(false),
          left(0),
          top(0),
          width(0),
          height(0),
          propertyGetHr("S_OK"),
          boundingRectangleHr("S_OK") {}
};

static bool readStringProperty(
    IUIAutomationElement *element,
    PROPERTYID propertyId,
    const char *label,
    std::string &value,
    std::string &hresult,
    std::string &error) {
    VARIANT variant;
    VariantInit(&variant);
    HRESULT hr = element->GetCurrentPropertyValue(propertyId, &variant);
    hresult = hresultName(hr);
    if (hr != S_OK) {
        VariantClear(&variant);
        error = std::string("IUIAutomationElement::GetCurrentPropertyValue(") +
                label + ") returned " + hresult;
        return false;
    }
    if (variant.vt != VT_BSTR) {
        error = std::string("IUIAutomationElement::GetCurrentPropertyValue(") +
                label + ") returned S_OK with variant type " +
                std::to_string(static_cast<int>(variant.vt));
        VariantClear(&variant);
        return false;
    }
    bool converted = bstrToUtf8(variant.bstrVal, value);
    VariantClear(&variant);
    if (!converted) {
        error = std::string("IUIAutomationElement::GetCurrentPropertyValue(") +
                label + ") returned a BSTR that was not valid UTF-16";
        return false;
    }
    return true;
}

static bool readControlTypeProperty(
    IUIAutomationElement *element,
    ClientNodeProperties &snapshot,
    std::string &error) {
    VARIANT variant;
    VariantInit(&variant);
    HRESULT hr = element->GetCurrentPropertyValue(kControlTypePropertyId,
                                                  &variant);
    snapshot.propertyGetHr = hresultName(hr);
    if (hr != S_OK) {
        VariantClear(&variant);
        error =
            "IUIAutomationElement::GetCurrentPropertyValue(controlType) returned " +
            snapshot.propertyGetHr;
        return false;
    }
    if (variant.vt != VT_I4) {
        error =
            "IUIAutomationElement::GetCurrentPropertyValue(controlType) returned S_OK with variant type " +
            std::to_string(static_cast<int>(variant.vt));
        VariantClear(&variant);
        return false;
    }
    snapshot.controlType = variant.lVal;
    VariantClear(&variant);
    return true;
}

static bool readBooleanProperty(
    IUIAutomationElement *element,
    PROPERTYID propertyId,
    const char *label,
    bool &value,
    std::string &hresult,
    std::string &error) {
    VARIANT variant;
    VariantInit(&variant);
    HRESULT hr = element->GetCurrentPropertyValue(propertyId, &variant);
    hresult = hresultName(hr);
    if (hr != S_OK) {
        VariantClear(&variant);
        error = std::string("IUIAutomationElement::GetCurrentPropertyValue(") +
                label + ") returned " + hresult;
        return false;
    }
    if (variant.vt != VT_BOOL) {
        error = std::string("IUIAutomationElement::GetCurrentPropertyValue(") +
                label + ") returned S_OK with variant type " +
                std::to_string(static_cast<int>(variant.vt));
        VariantClear(&variant);
        return false;
    }
    value = variant.boolVal != VARIANT_FALSE;
    VariantClear(&variant);
    return true;
}

static bool readNodeProperties(
    IUIAutomationElement *element,
    ClientNodeProperties &snapshot,
    std::string &error) {
    std::string hr;
    if (!readStringProperty(element, kNamePropertyId, "name",
                            snapshot.name, hr, error)) {
        snapshot.propertyGetHr = hr;
        return false;
    }
    if (!readStringProperty(element, kAutomationIdPropertyId, "automationId",
                            snapshot.automationId, hr, error)) {
        snapshot.propertyGetHr = hr;
        return false;
    }
    if (!readControlTypeProperty(element, snapshot, error)) {
        return false;
    }
    if (!readBooleanProperty(element, kIsEnabledPropertyId, "isEnabled",
                             snapshot.enabled, hr, error)) {
        snapshot.propertyGetHr = hr;
        return false;
    }
    if (!readBooleanProperty(element, kIsKeyboardFocusablePropertyId,
                             "isKeyboardFocusable", snapshot.focusable, hr,
                             error)) {
        snapshot.propertyGetHr = hr;
        return false;
    }
    RECT rectangle;
    memset(&rectangle, 0, sizeof(rectangle));
    HRESULT boundsHr =
        element->get_CurrentBoundingRectangle(&rectangle);
    snapshot.boundingRectangleHr = hresultName(boundsHr);
    if (boundsHr != S_OK) {
        error =
            "IUIAutomationElement::get_CurrentBoundingRectangle returned " +
            snapshot.boundingRectangleHr;
        return false;
    }
    snapshot.left = rectangle.left;
    snapshot.top = rectangle.top;
    snapshot.width = rectangle.right - rectangle.left;
    snapshot.height = rectangle.bottom - rectangle.top;
    return true;
}

static bool validateNodeProperties(
    const ClientNodeProperties &snapshot,
    const char *nodeName,
    const char *expectedName,
    const char *expectedAutomationId,
    int64_t expectedControlType,
    int64_t expectedLeft,
    int64_t expectedTop,
    int64_t expectedWidth,
    int64_t expectedHeight,
    std::string &error) {
    auto mismatch = [&](const char *field, const std::string &expected,
                        const std::string &observed) {
        error = std::string(nodeName) + " property " + field +
                " observed " + observed + ", expected " + expected;
        return false;
    };
    if (snapshot.propertyGetHr != "S_OK") {
        return mismatch("propertyGetHr", "\"S_OK\"",
                        "\"" + snapshot.propertyGetHr + "\"");
    }
    if (snapshot.boundingRectangleHr != "S_OK") {
        return mismatch("boundingRectangleHr", "\"S_OK\"",
                        "\"" + snapshot.boundingRectangleHr + "\"");
    }
    if (snapshot.name != expectedName) {
        return mismatch("name", jsonQuote(expectedName),
                        jsonQuote(snapshot.name));
    }
    if (snapshot.automationId != expectedAutomationId) {
        return mismatch("automationId", jsonQuote(expectedAutomationId),
                        jsonQuote(snapshot.automationId));
    }
    if (snapshot.controlType != expectedControlType) {
        return mismatch("controlType", std::to_string(expectedControlType),
                        std::to_string(snapshot.controlType));
    }
    if (!snapshot.enabled) {
        return mismatch("isEnabled", "true", "false");
    }
    if (!snapshot.focusable) {
        return mismatch("isKeyboardFocusable", "true", "false");
    }
    if (snapshot.left != expectedLeft || snapshot.top != expectedTop ||
        snapshot.width != expectedWidth ||
        snapshot.height != expectedHeight) {
        std::ostringstream expectedBounds;
        expectedBounds << "[" << expectedLeft << "," << expectedTop << ","
                       << expectedWidth << "," << expectedHeight << "]";
        std::ostringstream observedBounds;
        observedBounds << "[" << snapshot.left << "," << snapshot.top << ","
                       << snapshot.width << "," << snapshot.height << "]";
        return mismatch("bounds", expectedBounds.str(), observedBounds.str());
    }
    return true;
}

static void populateNodeIpcFields(
    ClientIpcFields &fields,
    const char *prefix,
    const ClientNodeProperties &snapshot) {
    const std::string base(prefix);
    fields.setString((base + "Name").c_str(), snapshot.name);
    fields.setString((base + "AutomationId").c_str(),
                     snapshot.automationId);
    fields.setNumber((base + "ControlType").c_str(),
                     snapshot.controlType);
    fields.setBoolean((base + "Enabled").c_str(), snapshot.enabled);
    fields.setBoolean((base + "Focusable").c_str(), snapshot.focusable);
    fields.setNumber((base + "Left").c_str(), snapshot.left);
    fields.setNumber((base + "Top").c_str(), snapshot.top);
    fields.setNumber((base + "Width").c_str(), snapshot.width);
    fields.setNumber((base + "Height").c_str(), snapshot.height);
    fields.setString((base + "PropertyGetHr").c_str(),
                     snapshot.propertyGetHr);
    fields.setString((base + "BoundsHr").c_str(),
                     snapshot.boundingRectangleHr);
}

struct NavigationEdge {
    std::string hr;
    bool automationIdNull;
    std::string automationId;
    NavigationEdge() : hr("S_OK"), automationIdNull(true) {}
};

struct ClientNavigationSnapshot {
    std::string walkerHr;
    NavigationEdge rootFirstChild;
    NavigationEdge buttonNextSibling;
    NavigationEdge toggleNextSibling;
    NavigationEdge toggleParent;
    NavigationEdge valueNextSibling;
    ClientNavigationSnapshot() : walkerHr("S_OK") {}
};

static bool readElementAutomationId(
    IUIAutomationElement *element,
    std::string &automationId,
    std::string &error) {
    std::string hr;
    if (!readStringProperty(element, kAutomationIdPropertyId,
                            "automationId", automationId, hr, error)) {
        error = "client navigation automationId read failed: " + error;
        return false;
    }
    return true;
}

static bool captureNavigationEdge(
    const char *operation,
    HRESULT navigationHr,
    IUIAutomationElement *target,
    bool nullAllowed,
    NavigationEdge &edge,
    std::string &error) {
    edge.hr = hresultName(navigationHr);
    if (navigationHr != S_OK) {
        error = std::string("IUIAutomationTreeWalker::") + operation +
                " returned " + edge.hr;
        return false;
    }
    if (target == NULL) {
        if (!nullAllowed) {
            error = std::string("IUIAutomationTreeWalker::") + operation +
                    " returned S_OK with a null element";
            return false;
        }
        edge.automationIdNull = true;
        edge.automationId.clear();
        return true;
    }
    edge.automationIdNull = false;
    if (!readElementAutomationId(target, edge.automationId, error)) {
        error = std::string("IUIAutomationTreeWalker::") + operation +
                " target " + error;
        return false;
    }
    return true;
}

static bool validateNavigation(
    const ClientNavigationSnapshot &navigation,
    std::string &error) {
    auto expectEdge = [&](const char *name, const NavigationEdge &edge,
                          bool expectedNull, const char *expectedId) {
        if (edge.hr != "S_OK") {
            error = std::string("client navigation ") + name +
                    " HR was " + edge.hr;
            return false;
        }
        if (expectedNull) {
            if (!edge.automationIdNull) {
                error = std::string("client navigation ") + name +
                        " automationId must be null";
                return false;
            }
            return true;
        }
        if (edge.automationIdNull ||
            edge.automationId != expectedId) {
            error = std::string("client navigation ") + name +
                    " automationId observed " +
                    (edge.automationIdNull
                         ? std::string("null")
                         : jsonQuote(edge.automationId)) +
                    ", expected " + jsonQuote(expectedId);
            return false;
        }
        return true;
    };
    if (navigation.walkerHr != "S_OK") {
        error = "IUIAutomation::get_ControlViewWalker returned " +
                navigation.walkerHr;
        return false;
    }
    return expectEdge("rootFirstChild", navigation.rootFirstChild, false,
                      kButtonAutomationId) &&
           expectEdge("buttonNextSibling", navigation.buttonNextSibling, false,
                      kToggleAutomationId) &&
           expectEdge("toggleNextSibling", navigation.toggleNextSibling, false,
                      kValueAutomationId) &&
           expectEdge("toggleParent", navigation.toggleParent, false,
                      kRootAutomationId) &&
           expectEdge("valueNextSibling", navigation.valueNextSibling, true,
                      "");
}

static void populateNavigationIpcFields(
    ClientIpcFields &fields,
    const ClientNavigationSnapshot &navigation) {
    fields.setString("navigationWalkerHr", navigation.walkerHr);
    fields.setString("rootFirstChildHr", navigation.rootFirstChild.hr);
    fields.setString("rootFirstChildAutomationId",
                     navigation.rootFirstChild.automationIdNull
                         ? ""
                         : navigation.rootFirstChild.automationId);
    if (navigation.rootFirstChild.automationIdNull) {
        fields.setNull("rootFirstChildAutomationId");
    }
    fields.setString("buttonNextSiblingHr",
                     navigation.buttonNextSibling.hr);
    fields.setString("buttonNextSiblingAutomationId",
                     navigation.buttonNextSibling.automationIdNull
                         ? ""
                         : navigation.buttonNextSibling.automationId);
    if (navigation.buttonNextSibling.automationIdNull) {
        fields.setNull("buttonNextSiblingAutomationId");
    }
    fields.setString("toggleNextSiblingHr",
                     navigation.toggleNextSibling.hr);
    fields.setString("toggleNextSiblingAutomationId",
                     navigation.toggleNextSibling.automationIdNull
                         ? ""
                         : navigation.toggleNextSibling.automationId);
    if (navigation.toggleNextSibling.automationIdNull) {
        fields.setNull("toggleNextSiblingAutomationId");
    }
    fields.setString("toggleParentHr", navigation.toggleParent.hr);
    fields.setString("toggleParentAutomationId",
                     navigation.toggleParent.automationIdNull
                         ? ""
                         : navigation.toggleParent.automationId);
    if (navigation.toggleParent.automationIdNull) {
        fields.setNull("toggleParentAutomationId");
    }
    fields.setString("valueNextSiblingHr",
                     navigation.valueNextSibling.hr);
    if (navigation.valueNextSibling.automationIdNull) {
        fields.setNull("valueNextSiblingAutomationId");
    } else {
        fields.setString("valueNextSiblingAutomationId",
                         navigation.valueNextSibling.automationId);
    }
}

struct ClientPatternsSnapshot {
    int64_t invokePatternId;
    bool invokePatternReturned;
    std::string invokeGetPatternHr;
    std::string invokeHr;
    bool invoked;
    std::string rootInvokeGetPatternHr;
    bool rootInvokePatternReturned;
    int64_t togglePatternId;
    bool togglePatternReturned;
    std::string toggleGetPatternHr;
    std::string toggleStateBefore;
    std::string toggleStateBeforeHr;
    std::string toggleHr;
    bool toggled;
    std::string toggleStateAfter;
    std::string toggleStateAfterHr;
    int64_t valuePatternId;
    bool valuePatternReturned;
    std::string valueGetPatternHr;
    std::string valueBefore;
    std::string valueBeforeHr;
    std::string setValueHr;
    bool setValueCalled;
    std::string requestedValue;
    std::string valueAfter;
    std::string valueAfterHr;

    ClientPatternsSnapshot()
        : invokePatternId(kInvokePatternId),
          invokePatternReturned(false),
          invokeGetPatternHr("NOT_ATTEMPTED"),
          invokeHr("NOT_ATTEMPTED"),
          invoked(false),
          rootInvokeGetPatternHr("NOT_ATTEMPTED"),
          rootInvokePatternReturned(false),
          togglePatternId(kTogglePatternId),
          togglePatternReturned(false),
          toggleGetPatternHr("NOT_ATTEMPTED"),
          toggleHr("NOT_ATTEMPTED"),
          toggled(false),
          valuePatternId(kValuePatternId),
          valuePatternReturned(false),
          valueGetPatternHr("NOT_ATTEMPTED"),
          setValueHr("NOT_ATTEMPTED"),
          setValueCalled(false) {}
};

static std::string toggleStateText(ToggleState state) {
    switch (state) {
        case ToggleState_Off:
            return "Off";
        case ToggleState_On:
            return "On";
        case ToggleState_Indeterminate:
            return "Indeterminate";
    }
    return "Unknown(" + std::to_string(static_cast<int>(state)) + ")";
}

static bool readValuePatternValue(
    IUIAutomationValuePattern *provider,
    std::string &value,
    std::string &hresult,
    std::string &error) {
    BSTR raw = NULL;
    HRESULT hr = provider->get_CurrentValue(&raw);
    hresult = hresultName(hr);
    if (hr != S_OK) {
        SysFreeString(raw);
        error = "IUIAutomationValuePattern::get_CurrentValue returned " +
                hresult;
        return false;
    }
    bool converted = bstrToUtf8(raw, value);
    SysFreeString(raw);
    if (!converted) {
        error =
            "IUIAutomationValuePattern::get_CurrentValue returned a BSTR "
            "that was not valid UTF-16";
        return false;
    }
    return true;
}

static bool performClientPatternActions(
    IUIAutomationElement *root,
    IUIAutomationElement *button,
    IUIAutomationElement *toggle,
    IUIAutomationElement *value,
    ClientPatternsSnapshot &patterns,
    std::string &failedStage,
    std::string &error) {
    failedStage = "client-patterns";

    ComRef<IUnknown> rootPattern;
    HRESULT rootPatternHr = root->GetCurrentPatternAs(
        kInvokePatternId, IID_IUIAutomationInvokePattern,
        reinterpret_cast<void **>(rootPattern.put()));
    patterns.rootInvokeGetPatternHr = hresultName(rootPatternHr);
    patterns.rootInvokePatternReturned = rootPattern.get() != NULL;
    if (!isAllowedRootPatternDiscoveryHr(patterns.rootInvokeGetPatternHr) ||
        patterns.rootInvokePatternReturned) {
        error =
            "IUIAutomationElement::GetCurrentPatternAs(root, InvokePattern) "
            "returned " +
            patterns.rootInvokeGetPatternHr +
            " with rootInvokePatternReturned=" +
            jsonBool(patterns.rootInvokePatternReturned) +
            "; expected no pattern with S_OK, S_FALSE, or UIA_E_NOTSUPPORTED";
        return false;
    }

    ComRef<IUIAutomationInvokePattern> invokePattern;
    HRESULT invokeGetHr = button->GetCurrentPatternAs(
        kInvokePatternId, IID_IUIAutomationInvokePattern,
        reinterpret_cast<void **>(invokePattern.put()));
    patterns.invokeGetPatternHr = hresultName(invokeGetHr);
    patterns.invokePatternReturned = invokePattern.get() != NULL;
    if (invokeGetHr != S_OK || !patterns.invokePatternReturned) {
        error =
            "IUIAutomationElement::GetCurrentPatternAs(button, InvokePattern) "
            "returned " +
            patterns.invokeGetPatternHr +
            " with patternReturned=" +
            jsonBool(patterns.invokePatternReturned);
        return false;
    }

    ComRef<IUIAutomationTogglePattern> togglePattern;
    HRESULT toggleGetHr = toggle->GetCurrentPatternAs(
        kTogglePatternId, IID_IUIAutomationTogglePattern,
        reinterpret_cast<void **>(togglePattern.put()));
    patterns.toggleGetPatternHr = hresultName(toggleGetHr);
    patterns.togglePatternReturned = togglePattern.get() != NULL;
    if (toggleGetHr != S_OK || !patterns.togglePatternReturned) {
        error =
            "IUIAutomationElement::GetCurrentPatternAs(toggle, TogglePattern) "
            "returned " +
            patterns.toggleGetPatternHr +
            " with patternReturned=" +
            jsonBool(patterns.togglePatternReturned);
        return false;
    }

    ComRef<IUIAutomationValuePattern> valuePattern;
    HRESULT valueGetHr = value->GetCurrentPatternAs(
        kValuePatternId, IID_IUIAutomationValuePattern,
        reinterpret_cast<void **>(valuePattern.put()));
    patterns.valueGetPatternHr = hresultName(valueGetHr);
    patterns.valuePatternReturned = valuePattern.get() != NULL;
    if (valueGetHr != S_OK || !patterns.valuePatternReturned) {
        error =
            "IUIAutomationElement::GetCurrentPatternAs(value, ValuePattern) "
            "returned " +
            patterns.valueGetPatternHr +
            " with patternReturned=" +
            jsonBool(patterns.valuePatternReturned);
        return false;
    }

    failedStage = "client-actions";
    patterns.invokeHr = hresultName(invokePattern.get()->Invoke());
    if (patterns.invokeHr != "S_OK") {
        error = "IUIAutomationInvokePattern::Invoke returned " +
                patterns.invokeHr;
        return false;
    }
    patterns.invoked = true;

    ToggleState toggleStateBefore = ToggleState_Indeterminate;
    patterns.toggleStateBeforeHr =
        hresultName(
            togglePattern.get()->get_CurrentToggleState(&toggleStateBefore));
    patterns.toggleStateBefore = toggleStateText(toggleStateBefore);
    if (patterns.toggleStateBeforeHr != "S_OK") {
        error =
            "IUIAutomationTogglePattern::get_CurrentToggleState(before) returned " +
                patterns.toggleStateBeforeHr;
        return false;
    }
    if (patterns.toggleStateBefore != "Off") {
        error =
            "IUIAutomationTogglePattern::get_CurrentToggleState(before) observed " +
                patterns.toggleStateBefore + ", expected Off";
        return false;
    }
    patterns.toggleHr = hresultName(togglePattern.get()->Toggle());
    if (patterns.toggleHr != "S_OK") {
        error = "IUIAutomationTogglePattern::Toggle returned " +
                patterns.toggleHr;
        return false;
    }
    patterns.toggled = true;
    ToggleState toggleStateAfter = ToggleState_Indeterminate;
    patterns.toggleStateAfterHr =
        hresultName(
            togglePattern.get()->get_CurrentToggleState(&toggleStateAfter));
    patterns.toggleStateAfter = toggleStateText(toggleStateAfter);
    if (patterns.toggleStateAfterHr != "S_OK") {
        error =
            "IUIAutomationTogglePattern::get_CurrentToggleState(after) returned " +
                patterns.toggleStateAfterHr;
        return false;
    }
    if (patterns.toggleStateAfter != "Off") {
        error =
            "IUIAutomationTogglePattern::get_CurrentToggleState(after) observed " +
                patterns.toggleStateAfter + ", expected Off";
        return false;
    }

    if (!readValuePatternValue(valuePattern.get(), patterns.valueBefore,
                               patterns.valueBeforeHr, error)) {
        return false;
    }
    if (patterns.valueBefore != "initial") {
        error = "IUIAutomationValuePattern::get_CurrentValue(before) observed " +
                jsonQuote(patterns.valueBefore) + ", expected \"initial\"";
        return false;
    }
    BSTR requested = SysAllocString(L"updated");
    if (requested == NULL) {
        error =
            "SysAllocString(updated) returned null before "
            "IUIAutomationValuePattern::SetValue";
        return false;
    }
    patterns.requestedValue = "updated";
    patterns.setValueHr =
        hresultName(valuePattern.get()->SetValue(requested));
    SysFreeString(requested);
    patterns.setValueCalled = true;
    if (patterns.setValueHr != "S_OK") {
        error = "IUIAutomationValuePattern::SetValue(updated) returned " +
                patterns.setValueHr;
        return false;
    }

    if (!readValuePatternValue(valuePattern.get(), patterns.valueAfter,
                               patterns.valueAfterHr, error)) {
        return false;
    }
    if (patterns.valueAfter != "initial") {
        error = "IUIAutomationValuePattern::get_CurrentValue(after) observed " +
                jsonQuote(patterns.valueAfter) + ", expected \"initial\"";
        return false;
    }
    return true;
}

static void populatePatternIpcFields(
    ClientIpcFields &fields,
    const ClientPatternsSnapshot &patterns) {
    fields.setNumber("invokePatternId", patterns.invokePatternId);
    fields.setString("invokeGetPatternHr", patterns.invokeGetPatternHr);
    fields.setBoolean("invokePatternReturned",
                      patterns.invokePatternReturned);
    fields.setString("invokeHr", patterns.invokeHr);
    fields.setBoolean("invoked", patterns.invoked);
    fields.setString("rootInvokeGetPatternHr",
                     patterns.rootInvokeGetPatternHr);
    fields.setBoolean("rootInvokePatternReturned",
                      patterns.rootInvokePatternReturned);
    fields.setNumber("togglePatternId", patterns.togglePatternId);
    fields.setString("toggleGetPatternHr", patterns.toggleGetPatternHr);
    fields.setBoolean("togglePatternReturned",
                      patterns.togglePatternReturned);
    fields.setString("toggleStateBefore", patterns.toggleStateBefore);
    fields.setString("toggleStateBeforeHr",
                     patterns.toggleStateBeforeHr);
    fields.setString("toggleHr", patterns.toggleHr);
    fields.setBoolean("toggled", patterns.toggled);
    fields.setString("toggleStateAfter", patterns.toggleStateAfter);
    fields.setString("toggleStateAfterHr",
                     patterns.toggleStateAfterHr);
    fields.setNumber("valuePatternId", patterns.valuePatternId);
    fields.setString("valueGetPatternHr", patterns.valueGetPatternHr);
    fields.setBoolean("valuePatternReturned",
                      patterns.valuePatternReturned);
    fields.setString("valueBefore", patterns.valueBefore);
    fields.setString("valueBeforeHr", patterns.valueBeforeHr);
    fields.setString("setValueHr", patterns.setValueHr);
    fields.setBoolean("setValueCalled", patterns.setValueCalled);
    fields.setString("requestedValue", patterns.requestedValue);
    fields.setString("valueAfter", patterns.valueAfter);
    fields.setString("valueAfterHr", patterns.valueAfterHr);
}

int clientMain(int argc, wchar_t **argv) {
    ClientArguments arguments;
    std::string error;
    if (!parseClientArguments(argc, argv, arguments, error)) {
        std::cerr << "client argument validation failed: " << error << "\n";
        return 1;
    }
    uint32_t clientPid = GetCurrentProcessId();
    std::string coInitializeResult = "NOT_ATTEMPTED";
    std::string coCreateResult = "NOT_ATTEMPTED";
    std::string elementFromHandleHr = "NOT_ATTEMPTED";
    std::string autoSetFocusQueryHr = "NOT_ATTEMPTED";
    std::string autoSetFocusBeforeHr = "NOT_ATTEMPTED";
    std::string autoSetFocusDisableHr = "NOT_ATTEMPTED";
    std::string autoSetFocusAfterHr = "NOT_ATTEMPTED";
    bool autoSetFocusBeforeEnabled = false;
    bool autoSetFocusAfterEnabled = false;
    bool explicitSetFocusCalled = false;

    bool executableOk = false;
    std::string pathError;
    std::string clientPath = executableProcessPathUtf8(pathError, executableOk);
    if (!executableOk ||
        !equalsIgnoreCase(pathBasename(clientPath), kClientExecutable)) {
        std::string detail = executableOk
            ? "client executable basename observed " +
                  jsonQuote(pathBasename(clientPath)) +
                  ", expected " + jsonQuote(kClientExecutable)
            : pathError;
        emitClientFailure(arguments, clientPid, coInitializeResult,
                          coCreateResult, elementFromHandleHr, false, false,
                          "client-identity", detail,
                          autoSetFocusQueryHr, autoSetFocusBeforeHr,
                          autoSetFocusBeforeEnabled, autoSetFocusDisableHr,
                          autoSetFocusAfterHr, autoSetFocusAfterEnabled,
                          explicitSetFocusCalled);
        return 1;
    }

    ComGuard com;
    ComRef<IUIAutomation> automation;
    ComRef<IUIAutomation2> automation2;
    ComRef<IUIAutomationElement> rootElement;
    ComRef<IUIAutomationElement> buttonElement;
    ComRef<IUIAutomationElement> toggleElement;
    ComRef<IUIAutomationElement> valueElement;
    ComRef<IUIAutomationElement> parentElement;
    ComRef<IUIAutomationElement> tailElement;
    ComRef<IUIAutomationTreeWalker> walker;
    bool enumerationAttempted = false;
    bool elementReturned = false;

    auto resetClientComState = [&]() {
        walker.reset();
        tailElement.reset();
        parentElement.reset();
        valueElement.reset();
        toggleElement.reset();
        buttonElement.reset();
        rootElement.reset();
        automation2.reset();
        automation.reset();
        com.uninitialize();
    };

    auto failClient = [&](const std::string &stage,
                          const std::string &detail) -> int {
        resetClientComState();
        emitClientFailure(arguments, clientPid, coInitializeResult,
                          coCreateResult, elementFromHandleHr,
                          enumerationAttempted, elementReturned, stage,
                          detail, autoSetFocusQueryHr,
                          autoSetFocusBeforeHr,
                          autoSetFocusBeforeEnabled,
                          autoSetFocusDisableHr, autoSetFocusAfterHr,
                          autoSetFocusAfterEnabled,
                          explicitSetFocusCalled);
        return 1;
    };

    HRESULT coHr = E_FAIL;
    bool coStrictOk = com.initialize(coHr);
    coInitializeResult = hresultName(coHr);
    if (!coStrictOk) {
        return failClient(
            "client-com",
            "CoInitializeEx(COINIT_APARTMENTTHREADED) returned " +
                coInitializeResult + "; expected S_OK");
    }

    HRESULT createHr = CoCreateInstance(
        CLSID_CUIAutomation8, NULL, CLSCTX_INPROC_SERVER, IID_IUIAutomation,
        reinterpret_cast<void **>(automation.put()));
    coCreateResult = hresultName(createHr);
    if (createHr != S_OK || automation.get() == NULL) {
        return failClient(
            "client-com",
            "CoCreateInstance(CLSID_CUIAutomation8, IID_IUIAutomation) returned " +
                coCreateResult + " with automationObjectReturned=" +
                jsonBool(automation.get() != NULL));
    }

    HRESULT autoSetFocusQueryHrRaw = automation.get()->QueryInterface(
        IID_IUIAutomation2,
        reinterpret_cast<void **>(automation2.put()));
    autoSetFocusQueryHr = hresultName(autoSetFocusQueryHrRaw);
    if (autoSetFocusQueryHrRaw != S_OK || automation2.get() == NULL) {
        return failClient(
            "client-automation-policy",
            "IUIAutomation::QueryInterface(IID_IUIAutomation2) returned " +
                autoSetFocusQueryHr +
                " with automation2ObjectReturned=" +
                jsonBool(automation2.get() != NULL) +
                "; the bounded client must disable AutoSetFocus before ElementFromHandle");
    }

    BOOL autoSetFocusBefore = TRUE;
    HRESULT autoSetFocusBeforeHrRaw =
        automation2.get()->get_AutoSetFocus(&autoSetFocusBefore);
    autoSetFocusBeforeHr = hresultName(autoSetFocusBeforeHrRaw);
    autoSetFocusBeforeEnabled = autoSetFocusBefore != FALSE;
    if (autoSetFocusBeforeHrRaw != S_OK) {
        return failClient(
            "client-automation-policy",
            "IUIAutomation2::get_AutoSetFocus(before) returned " +
                autoSetFocusBeforeHr);
    }

    HRESULT autoSetFocusDisableHrRaw =
        automation2.get()->put_AutoSetFocus(FALSE);
    autoSetFocusDisableHr = hresultName(autoSetFocusDisableHrRaw);
    if (autoSetFocusDisableHrRaw != S_OK) {
        return failClient(
            "client-automation-policy",
            "IUIAutomation2::put_AutoSetFocus(FALSE) returned " +
                autoSetFocusDisableHr);
    }

    BOOL autoSetFocusAfter = TRUE;
    HRESULT autoSetFocusAfterHrRaw =
        automation2.get()->get_AutoSetFocus(&autoSetFocusAfter);
    autoSetFocusAfterHr = hresultName(autoSetFocusAfterHrRaw);
    autoSetFocusAfterEnabled = autoSetFocusAfter != FALSE;
    if (autoSetFocusAfterHrRaw != S_OK ||
        autoSetFocusAfterEnabled) {
        return failClient(
            "client-automation-policy",
            "IUIAutomation2::get_AutoSetFocus(after) returned " +
                autoSetFocusAfterHr +
                " with autoSetFocusAfterEnabled=" +
                jsonBool(autoSetFocusAfterEnabled) +
                "; expected S_OK with disabled false");
    }

    enumerationAttempted = true;
    HRESULT attachHr = automation.get()->ElementFromHandle(
        arguments.hostHwnd, rootElement.put());
    elementFromHandleHr = hresultName(attachHr);
    elementReturned = rootElement.get() != NULL;

    if (!elementReturned) {
        if (!isAllowedClientAttachmentSkipHr(elementFromHandleHr)) {
            return failClient(
                "client-attachment",
                "IUIAutomation::ElementFromHandle returned " +
                    elementFromHandleHr +
                    " with a null element; HRESULT is outside the bounded attachment-skip set");
        }
        ClientIpcFields skipFields;
        skipFields.applyIdentity(arguments, clientPid);
        skipFields.setString("coInitializeExResult", coInitializeResult);
        skipFields.setString("coCreateUiaResult", coCreateResult);
        skipFields.setString("status", kClientIpcStatusSkipped);
        skipFields.setString("stage", kClientAttachmentStage);
        skipFields.setString("reason",
                             clientAttachmentSkipReason(elementFromHandleHr));
        skipFields.setString("elementFromHandleHr", elementFromHandleHr);
        skipFields.setBoolean("elementReturned", false);
        skipFields.setBoolean("enumerationAttempted", true);
        skipFields.setString("autoSetFocusQueryHr", autoSetFocusQueryHr);
        skipFields.setString("autoSetFocusBeforeHr", autoSetFocusBeforeHr);
        skipFields.setBoolean("autoSetFocusBeforeEnabled",
                              autoSetFocusBeforeEnabled);
        skipFields.setString("autoSetFocusDisableHr", autoSetFocusDisableHr);
        skipFields.setString("autoSetFocusAfterHr", autoSetFocusAfterHr);
        skipFields.setBoolean("autoSetFocusAfterEnabled",
                              autoSetFocusAfterEnabled);
        skipFields.setBoolean("explicitSetFocusCalled",
                              explicitSetFocusCalled);
        resetClientComState();
        if (!writeClientIpc(arguments, skipFields, error)) {
            std::cerr << "client skip IPC write failed: " << error << "\n";
            return 1;
        }
        return 0;
    }
    if (attachHr != S_OK) {
        return failClient(
            "client-attachment",
            "IUIAutomation::ElementFromHandle returned " +
                elementFromHandleHr +
                " with a non-null element; expected S_OK");
    }

    ClientNodeProperties rootProperties;
    if (!readNodeProperties(rootElement.get(), rootProperties, error)) {
        return failClient("client-properties", error);
    }
    if (!validateNodeProperties(
            rootProperties, "root", kRootName, kRootAutomationId,
            kRootControlType, 0, 0, 360, 140, error)) {
        return failClient("client-properties", error);
    }

    ClientNavigationSnapshot navigation;
    HRESULT walkerHr = automation.get()->get_ControlViewWalker(
        walker.put());
    navigation.walkerHr = hresultName(walkerHr);
    if (walkerHr != S_OK || walker.get() == NULL) {
        return failClient(
            "client-navigation",
            "IUIAutomation::get_ControlViewWalker returned " +
                navigation.walkerHr + " with walkerReturned=" +
                jsonBool(walker.get() != NULL));
    }

    HRESULT firstChildHr =
        walker.get()->GetFirstChildElement(rootElement.get(),
                                           buttonElement.put());
    if (!captureNavigationEdge("GetFirstChildElement", firstChildHr,
                               buttonElement.get(), false,
                               navigation.rootFirstChild, error)) {
        return failClient("client-navigation", error);
    }
    HRESULT buttonSiblingHr =
        walker.get()->GetNextSiblingElement(buttonElement.get(),
                                            toggleElement.put());
    if (!captureNavigationEdge("GetNextSiblingElement(button)",
                               buttonSiblingHr, toggleElement.get(), false,
                               navigation.buttonNextSibling, error)) {
        return failClient("client-navigation", error);
    }
    HRESULT toggleSiblingHr =
        walker.get()->GetNextSiblingElement(toggleElement.get(),
                                            valueElement.put());
    if (!captureNavigationEdge("GetNextSiblingElement(toggle)",
                               toggleSiblingHr, valueElement.get(), false,
                               navigation.toggleNextSibling, error)) {
        return failClient("client-navigation", error);
    }
    HRESULT toggleParentHr =
        walker.get()->GetParentElement(toggleElement.get(),
                                       parentElement.put());
    if (!captureNavigationEdge("GetParentElement(toggle)", toggleParentHr,
                               parentElement.get(), false,
                               navigation.toggleParent, error)) {
        return failClient("client-navigation", error);
    }
    HRESULT valueSiblingHr =
        walker.get()->GetNextSiblingElement(valueElement.get(),
                                            tailElement.put());
    if (!captureNavigationEdge("GetNextSiblingElement(value)", valueSiblingHr,
                               tailElement.get(), true,
                               navigation.valueNextSibling, error)) {
        return failClient("client-navigation", error);
    }
    if (!validateNavigation(navigation, error)) {
        return failClient("client-navigation", error);
    }

    std::vector<std::string> observedIds;
    auto observeIdentity = [&](const std::string &automationId) {
        if (automationId.empty()) {
            return;
        }
        if (std::find(observedIds.begin(), observedIds.end(), automationId) ==
            observedIds.end()) {
            observedIds.push_back(automationId);
        }
    };
    observeIdentity(rootProperties.automationId);
    observeIdentity(navigation.rootFirstChild.automationId);
    observeIdentity(navigation.buttonNextSibling.automationId);
    observeIdentity(navigation.toggleNextSibling.automationId);
    observeIdentity(navigation.toggleParent.automationId);
    if (observedIds.size() != 4) {
        return failClient(
            "client-navigation",
            "ControlViewWalker observed " +
                std::to_string(observedIds.size()) +
                " distinct automation identities across the root, child, sibling, and parent navigation edges; expected 4");
    }

    ClientNodeProperties buttonProperties;
    if (!readNodeProperties(buttonElement.get(), buttonProperties, error) ||
        !validateNodeProperties(
            buttonProperties, "button", kButtonName, kButtonAutomationId,
            kButtonControlType, 0, 0, 360, 34, error)) {
        return failClient("client-properties", error);
    }
    ClientNodeProperties toggleProperties;
    if (!readNodeProperties(toggleElement.get(), toggleProperties, error) ||
        !validateNodeProperties(
            toggleProperties, "toggle", kToggleName, kToggleAutomationId,
            kToggleControlType, 0, 40, 360, 28, error)) {
        return failClient("client-properties", error);
    }
    ClientNodeProperties valueProperties;
    if (!readNodeProperties(valueElement.get(), valueProperties, error) ||
        !validateNodeProperties(
            valueProperties, "value", kValueName, kValueAutomationId,
            kValueControlType, 0, 72, 360, 28, error)) {
        return failClient("client-properties", error);
    }

    ClientIpcFields passedFields;
    passedFields.applyIdentity(arguments, clientPid);
    passedFields.setString("coInitializeExResult", coInitializeResult);
    passedFields.setString("coCreateUiaResult", coCreateResult);
    passedFields.setString("elementFromHandleHr", elementFromHandleHr);
    passedFields.setBoolean("elementReturned", true);
    passedFields.setBoolean("enumerationAttempted", true);
    passedFields.setString("autoSetFocusQueryHr", autoSetFocusQueryHr);
    passedFields.setString("autoSetFocusBeforeHr", autoSetFocusBeforeHr);
    passedFields.setBoolean("autoSetFocusBeforeEnabled",
                            autoSetFocusBeforeEnabled);
    passedFields.setString("autoSetFocusDisableHr", autoSetFocusDisableHr);
    passedFields.setString("autoSetFocusAfterHr", autoSetFocusAfterHr);
    passedFields.setBoolean("autoSetFocusAfterEnabled",
                            autoSetFocusAfterEnabled);
    passedFields.setBoolean("explicitSetFocusCalled",
                            explicitSetFocusCalled);
    populateNodeIpcFields(passedFields, "root", rootProperties);
    populateNodeIpcFields(passedFields, "button", buttonProperties);
    populateNodeIpcFields(passedFields, "toggle", toggleProperties);
    populateNodeIpcFields(passedFields, "value", valueProperties);
    populateNavigationIpcFields(passedFields, navigation);

    ClientPatternsSnapshot patterns;
    std::string patternFailureStage;
    if (!performClientPatternActions(
            rootElement.get(), buttonElement.get(),
            toggleElement.get(), valueElement.get(), patterns,
            patternFailureStage, error)) {
        return failClient(patternFailureStage, error);
    }
    populatePatternIpcFields(passedFields, patterns);

    passedFields.setString("status", kClientIpcStatusPassed);
    passedFields.setNull("stage");
    passedFields.setString("reason", kClientPassedReason);

    resetClientComState();
    if (!writeClientIpc(arguments, passedFields, error)) {
        std::cerr << "client passed IPC write failed: " << error << "\n";
        return 1;
    }
    return 0;
}

} // namespace

int wmain(int argc, wchar_t **argv) {
    return clientMain(argc, argv);
}

#endif
