// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

/// @title AttestoryRegistry
/// @notice Keeps what services declare about their enclaves, what reporters found, and what services answered, side by side and
///         for good. Nothing here is a verdict: a declaration is the caller's statement, a report is the reporter's statement.
/// @dev No owner, no admin, no fee, no pause, no upgrade, and it never holds ETH. Every entry is tied to msg.sender (or, for
///      declareBySig, to the signer), so nobody can write in another address's name. Subjects are domain names spelled one
///      way only, which is what lets a reader find everything written about one domain.
contract AttestoryRegistry {
    // ------------------------------------------------------------------ types

    /// @notice One published checklist. `items` items take two bits each in a report's resultBits.
    struct Checklist {
        address publisher;
        uint64 at;
        uint8 items;
        bytes32 textHash;
    }

    /// @notice The newest declaration of one address for one domain. Older versions stay in the Declared events.
    struct Declaration {
        uint64 at;
        uint32 version;
        bytes32 endpointsHash;
        bytes32 measurementsHash;
        bytes32 repoHash;
    }

    struct Report {
        address reporter;
        uint64 at;
        uint32 checklist;
        bytes32 subject;
        uint256 resultBits;
        bytes32 evidenceHash;
        /// Newer report by the same reporter that replaces this one, 0 while there is none.
        uint256 supersededBy;
        /// Older report this one replaces, 0 when there is none.
        uint256 supersedes;
    }

    struct Reply {
        address from;
        uint64 at;
        bytes32 replyHash;
    }

    // -------------------------------------------------------------- constants

    uint256 public constant MAX_ITEMS = 128;
    /// @notice Replies one address may add to one report. Keeps a reply list readable; other addresses are not affected.
    uint256 public constant MAX_REPLIES_EACH = 8;
    uint256 public constant MAX_PAGE = 100;

    bytes32 public constant DECLARE_TYPEHASH = keccak256(
        "Declare(string domain,bytes32 endpointsHash,bytes32 measurementsHash,bytes32 repoHash,address declarer,uint256 nonce,uint256 deadline)"
    );
    bytes32 private constant DOMAIN_TYPEHASH =
        keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");
    /// @dev Half of the secp256k1 order: only the lower of the two valid s values is accepted.
    uint256 private constant HALF_N = 0x7FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF5D576E7357A4501DDFE92F46681B20A0;

    // ---------------------------------------------------------------- storage

    Checklist[] private _checklists;
    Report[] private _reports;
    bytes32[] private _subjects;

    /// @notice The domain name behind a subject id; empty while nobody has opened it.
    mapping(bytes32 subject => string) public domainOf;
    mapping(bytes32 subject => mapping(address who => Declaration)) private _declarations;
    mapping(bytes32 subject => address[]) private _declarers;
    mapping(bytes32 subject => uint256[]) private _reportsOf;
    mapping(uint256 reportId => Reply[]) private _replies;
    /// @dev Positions in _replies per address, so one address's replies are found however many others there are.
    mapping(uint256 reportId => mapping(address who => uint64[])) private _repliesBy;
    /// @dev Report ids per reporter and subject, so one reporter's reports are found however many others there are.
    mapping(bytes32 subject => mapping(address reporter => uint64[])) private _reportsBy;
    /// @dev The report in which a reporter filed an evidence hash for a subject, 0 while there is none.
    mapping(bytes32 key => uint256) private _filed;
    /// @notice Next EIP-712 nonce per declarer.
    mapping(address => uint256) public nonces;

    // ----------------------------------------------------------------- events

    event ChecklistPublished(uint256 indexed checklist, address indexed publisher, uint8 items, bytes32 textHash);
    event SubjectOpened(bytes32 indexed subject, string domain, address indexed by);
    event Declared(
        bytes32 indexed subject,
        address indexed declarer,
        uint32 version,
        bytes32 endpointsHash,
        bytes32 measurementsHash,
        bytes32 repoHash
    );
    event Reported(
        uint256 indexed reportId,
        bytes32 indexed subject,
        address indexed reporter,
        uint32 checklist,
        uint256 resultBits,
        bytes32 evidenceHash
    );
    event Replied(uint256 indexed reportId, address indexed from, uint256 index, bytes32 replyHash);
    event Superseded(uint256 indexed oldReportId, uint256 indexed newReportId, address indexed reporter);

    // ----------------------------------------------------------------- errors

    error BadDomain();
    error BadChecklist();
    error UnknownChecklist();
    error UnknownSubject();
    error UnknownReport();
    error EmptyHash();
    error EmptyResult();
    error BitsOutOfRange();
    error AlreadyReported();
    error NotTheReporter();
    error NotADeclarer();
    error TooManyReplies();
    error AlreadySuperseded();
    error OrderReversed();
    error DifferentSubject();
    error Expired();
    error BadSignature();

    // ------------------------------------------------------------ constructor

    /// @param items number of items in checklist 1
    /// @param textHash keccak256 of the exact text of checklist 1, published by the deployer
    constructor(uint8 items, bytes32 textHash) {
        // Id 0 means "none" everywhere, so both lists start at 1.
        _reports.push();
        _checklists.push();
        _publish(items, textHash);
    }

    // -------------------------------------------------------------- checklist

    /// @notice Publishes a checklist under the next number. Open to anyone; a published checklist can never change.
    function publishChecklist(uint8 items, bytes32 textHash) external returns (uint256) {
        return _publish(items, textHash);
    }

    function _publish(uint8 items, bytes32 textHash) private returns (uint256 id) {
        if (items == 0 || items > MAX_ITEMS) revert BadChecklist();
        if (textHash == 0) revert EmptyHash();
        id = _checklists.length;
        // forge-lint: disable-next-line(unsafe-typecast)
        _checklists.push(Checklist(msg.sender, uint64(block.timestamp), items, textHash));
        emit ChecklistPublished(id, msg.sender, items, textHash);
    }

    // --------------------------------------------------------------- subjects

    /// @notice The id of a domain. Reverts unless the domain is written the one accepted way.
    function subjectId(string calldata domain) public pure returns (bytes32) {
        _checkDomain(bytes(domain));
        return keccak256(bytes(domain));
    }

    /// @notice Makes a domain known so that reports can name it. Opening says nothing about the domain and gives no rights.
    function open(string calldata domain) public returns (bytes32 subject) {
        subject = subjectId(domain);
        if (bytes(domainOf[subject]).length == 0) {
            domainOf[subject] = domain;
            _subjects.push(subject);
            emit SubjectOpened(subject, domain, msg.sender);
        }
    }

    /// @dev Lower-case letters, digits and inner hyphens; 2 or more labels of 1 to 63; 4 to 253 characters in all.
    function _checkDomain(bytes calldata d) private pure {
        uint256 n = d.length;
        if (n < 4 || n > 253) revert BadDomain();
        uint256 label;
        bool dotted;
        bytes1 prev = ".";
        for (uint256 i; i < n; ++i) {
            bytes1 c = d[i];
            if (c == ".") {
                if (label == 0 || prev == "-") revert BadDomain();
                label = 0;
                dotted = true;
            } else {
                bool alnum = (c >= "a" && c <= "z") || (c >= "0" && c <= "9");
                if (!alnum && (c != "-" || label == 0)) revert BadDomain();
                if (++label > 63) revert BadDomain();
            }
            prev = c;
        }
        if (!dotted || label == 0 || prev == "-") revert BadDomain();
    }

    // ------------------------------------------------------------ declarations

    /// @notice States where a service's reports are, what its code measures as, and where its source is. Anyone may call it for
    ///         any domain: it is the caller's statement, and it counts as the service's own only when the domain itself lists
    ///         the caller (the site reads /.well-known/attestory.json for that).
    /// @param measurementsHash 0 when no measurements are declared
    /// @param repoHash 0 when no repository is declared
    function declare(string calldata domain, bytes32 endpointsHash, bytes32 measurementsHash, bytes32 repoHash)
        external
        returns (uint32 version)
    {
        return _declare(msg.sender, domain, endpointsHash, measurementsHash, repoHash);
    }

    /// @notice Same as declare, for an address that signs the statement (EIP-712) while someone else sends the transaction.
    function declareBySig(
        string calldata domain,
        bytes32 endpointsHash,
        bytes32 measurementsHash,
        bytes32 repoHash,
        address declarer,
        uint256 deadline,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external returns (uint32 version) {
        if (block.timestamp > deadline) revert Expired();
        bytes32 structHash = keccak256(
            abi.encode(
                DECLARE_TYPEHASH,
                keccak256(bytes(domain)),
                endpointsHash,
                measurementsHash,
                repoHash,
                declarer,
                nonces[declarer]++,
                deadline
            )
        );
        if (uint256(s) > HALF_N) revert BadSignature();
        address signer = ecrecover(keccak256(abi.encodePacked(hex"1901", DOMAIN_SEPARATOR(), structHash)), v, r, s);
        if (signer == address(0) || signer != declarer) revert BadSignature();
        return _declare(declarer, domain, endpointsHash, measurementsHash, repoHash);
    }

    function _declare(address who, string calldata domain, bytes32 endpointsHash, bytes32 measurementsHash, bytes32 repoHash)
        private
        returns (uint32 version)
    {
        if (endpointsHash == 0) revert EmptyHash();
        bytes32 subject = open(domain);
        Declaration storage d = _declarations[subject][who];
        version = d.version + 1;
        if (version == 1) _declarers[subject].push(who);
        d.at = uint64(block.timestamp);
        d.version = version;
        d.endpointsHash = endpointsHash;
        d.measurementsHash = measurementsHash;
        d.repoHash = repoHash;
        emit Declared(subject, who, version, endpointsHash, measurementsHash, repoHash);
    }

    /// @dev Computed on every call, so a signature never carries over to another chain after a split.
    function DOMAIN_SEPARATOR() public view returns (bytes32) {
        return keccak256(
            abi.encode(DOMAIN_TYPEHASH, keccak256("AttestoryRegistry"), keccak256("1"), block.chainid, address(this))
        );
    }

    // ---------------------------------------------------------------- reports

    /// @notice Files the result of one check under the caller's address.
    /// @param resultBits two bits per item, item 0 lowest: 0 not checked, 1 evidence found, 2 not found, 3 does not match
    /// @param evidenceHash keccak256 of the evidence file
    function report(bytes32 subject, uint32 checklist, uint256 resultBits, bytes32 evidenceHash)
        public
        returns (uint256 id)
    {
        if (bytes(domainOf[subject]).length == 0) revert UnknownSubject();
        if (checklist == 0 || checklist >= _checklists.length) revert UnknownChecklist();
        if (resultBits == 0) revert EmptyResult();
        uint256 width = 2 * uint256(_checklists[checklist].items);
        if (width < 256 && resultBits >> width != 0) revert BitsOutOfRange();
        if (evidenceHash == 0) revert EmptyHash();
        bytes32 key = keccak256(abi.encode(msg.sender, subject, evidenceHash));
        if (_filed[key] != 0) revert AlreadyReported();

        id = _reports.length;
        _filed[key] = id;
        Report storage r = _reports.push();
        r.reporter = msg.sender;
        r.at = uint64(block.timestamp);
        r.checklist = checklist;
        r.subject = subject;
        r.resultBits = resultBits;
        r.evidenceHash = evidenceHash;
        _reportsOf[subject].push(id);
        // forge-lint: disable-next-line(unsafe-typecast)
        _reportsBy[subject][msg.sender].push(uint64(id));
        emit Reported(id, subject, msg.sender, checklist, resultBits, evidenceHash);
    }

    /// @notice Opens the domain when needed and files a report; when `oldReportId` is not 0 the new report replaces it.
    function reportDomain(
        string calldata domain,
        uint32 checklist,
        uint256 resultBits,
        bytes32 evidenceHash,
        uint256 oldReportId
    ) external returns (uint256 id) {
        id = report(open(domain), checklist, resultBits, evidenceHash);
        if (oldReportId != 0) supersede(oldReportId, id);
    }

    /// @notice Points an older report of the caller to a newer one about the same domain. Both stay readable for good.
    function supersede(uint256 oldReportId, uint256 newReportId) public {
        Report storage a = _reportAt(oldReportId);
        Report storage b = _reportAt(newReportId);
        if (a.reporter != msg.sender || b.reporter != msg.sender) revert NotTheReporter();
        if (a.subject != b.subject) revert DifferentSubject();
        if (newReportId <= oldReportId) revert OrderReversed();
        if (a.supersededBy != 0 || b.supersedes != 0) revert AlreadySuperseded();
        a.supersededBy = newReportId;
        b.supersedes = oldReportId;
        emit Superseded(oldReportId, newReportId, msg.sender);
    }

    /// @notice Answers a report. Only an address that has declared for the same domain can answer.
    function reply(uint256 reportId, bytes32 replyHash) external returns (uint256 index) {
        Report storage r = _reportAt(reportId);
        if (replyHash == 0) revert EmptyHash();
        if (_declarations[r.subject][msg.sender].version == 0) revert NotADeclarer();
        uint64[] storage mine = _repliesBy[reportId][msg.sender];
        if (mine.length >= MAX_REPLIES_EACH) revert TooManyReplies();
        index = _replies[reportId].length;
        // forge-lint: disable-next-line(unsafe-typecast)
        mine.push(uint64(index));
        _replies[reportId].push(Reply(msg.sender, uint64(block.timestamp), replyHash));
        emit Replied(reportId, msg.sender, index, replyHash);
    }

    function _reportAt(uint256 id) private view returns (Report storage) {
        if (id == 0 || id >= _reports.length) revert UnknownReport();
        return _reports[id];
    }

    // ------------------------------------------------------------------ views

    /// @notice Number of subjects, reports and checklists.
    function counts() external view returns (uint256 subjects, uint256 reports, uint256 checklists) {
        return (_subjects.length, _reports.length - 1, _checklists.length - 1);
    }

    function checklistAt(uint256 id) external view returns (Checklist memory) {
        if (id == 0 || id >= _checklists.length) revert UnknownChecklist();
        return _checklists[id];
    }

    function reportAt(uint256 id) external view returns (Report memory) {
        return _reportAt(id);
    }

    /// @notice State of one item in a report: 0 not checked, 1 found, 2 not found, 3 does not match.
    function itemState(uint256 reportId, uint256 item) external view returns (uint8) {
        Report storage r = _reportAt(reportId);
        if (item >= _checklists[r.checklist].items) revert BitsOutOfRange();
        // forge-lint: disable-next-line(unsafe-typecast)
        return uint8((r.resultBits >> (2 * item)) & 3);
    }

    function declarationOf(bytes32 subject, address who) external view returns (Declaration memory) {
        return _declarations[subject][who];
    }

    /// @notice Newest declaration of each given address for one domain; version 0 means that address never declared for it.
    ///         A reader who knows which addresses the domain itself lists finds them here, whatever else was declared.
    function declarationsOf(bytes32 subject, address[] calldata who) external view returns (Declaration[] memory list) {
        list = new Declaration[](who.length);
        for (uint256 i; i < who.length; ++i) list[i] = _declarations[subject][who[i]];
    }

    /// @notice The report in which `reporter` filed `evidenceHash` for this domain, 0 when there is none.
    function reportIdOf(bytes32 subject, address reporter, bytes32 evidenceHash) external view returns (uint256) {
        return _filed[keccak256(abi.encode(reporter, subject, evidenceHash))];
    }

    /// @notice Number of replies one address has added to one report.
    function repliesBy(uint256 reportId, address who) external view returns (uint256) {
        return _repliesBy[reportId][who].length;
    }

    function subjectsPage(uint256 start, uint256 count) external view returns (bytes32[] memory ids, string[] memory domains) {
        uint256 n = _span(_subjects.length, start, count);
        ids = new bytes32[](n);
        domains = new string[](n);
        for (uint256 i; i < n; ++i) {
            ids[i] = _subjects[start + i];
            domains[i] = domainOf[ids[i]];
        }
    }

    function declarersPage(bytes32 subject, uint256 start, uint256 count)
        external
        view
        returns (uint256 total, address[] memory who, Declaration[] memory what)
    {
        address[] storage all = _declarers[subject];
        total = all.length;
        uint256 n = _span(total, start, count);
        who = new address[](n);
        what = new Declaration[](n);
        for (uint256 i; i < n; ++i) {
            who[i] = all[start + i];
            what[i] = _declarations[subject][who[i]];
        }
    }

    /// @notice Reports about one domain, newest first.
    function reportsPage(bytes32 subject, uint256 start, uint256 count)
        external
        view
        returns (uint256 total, uint256[] memory ids, Report[] memory list, uint256[] memory replyCounts)
    {
        uint256[] storage all = _reportsOf[subject];
        total = all.length;
        ids = new uint256[](_span(total, start, count));
        for (uint256 i; i < ids.length; ++i) ids[i] = all[total - 1 - start - i];
        (list, replyCounts) = _load(ids);
    }

    /// @notice One reporter's reports about one domain, newest first. Reports by anyone else cannot push them out of reach.
    function reportsByPage(bytes32 subject, address reporter, uint256 start, uint256 count)
        external
        view
        returns (uint256 total, uint256[] memory ids, Report[] memory list, uint256[] memory replyCounts)
    {
        uint64[] storage all = _reportsBy[subject][reporter];
        total = all.length;
        ids = new uint256[](_span(total, start, count));
        for (uint256 i; i < ids.length; ++i) ids[i] = all[total - 1 - start - i];
        (list, replyCounts) = _load(ids);
    }

    function _load(uint256[] memory ids) private view returns (Report[] memory list, uint256[] memory replyCounts) {
        list = new Report[](ids.length);
        replyCounts = new uint256[](ids.length);
        for (uint256 i; i < ids.length; ++i) {
            list[i] = _reports[ids[i]];
            replyCounts[i] = _replies[ids[i]].length;
        }
    }

    /// @notice Every reply the given addresses added to one report, address by address, oldest first. At most
    ///         MAX_REPLIES_EACH per address, so the replies of addresses a domain lists are always found.
    function repliesFrom(uint256 reportId, address[] calldata who) external view returns (Reply[] memory list) {
        uint256 n;
        for (uint256 i; i < who.length; ++i) n += _repliesBy[reportId][who[i]].length;
        list = new Reply[](n);
        uint256 k;
        for (uint256 i; i < who.length; ++i) {
            uint64[] storage mine = _repliesBy[reportId][who[i]];
            for (uint256 j; j < mine.length; ++j) list[k++] = _replies[reportId][mine[j]];
        }
    }

    function repliesPage(uint256 reportId, uint256 start, uint256 count)
        external
        view
        returns (uint256 total, Reply[] memory list)
    {
        Reply[] storage all = _replies[reportId];
        total = all.length;
        uint256 n = _span(total, start, count);
        list = new Reply[](n);
        for (uint256 i; i < n; ++i) list[i] = all[start + i];
    }

    function _span(uint256 length, uint256 start, uint256 count) private pure returns (uint256) {
        if (start >= length) return 0;
        uint256 n = length - start;
        if (count < n) n = count;
        return n > MAX_PAGE ? MAX_PAGE : n;
    }
}
